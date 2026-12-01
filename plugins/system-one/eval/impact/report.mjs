#!/usr/bin/env node
// Impact metrics for any window, per workspace and overall, with bootstrap intervals and per-arm A/B verdicts.
import fs from 'node:fs';
import path from 'node:path';
import { abBucket } from '../../lib/config.mjs';
import { CORRECTION_THRESHOLD, MIN_TASKS_PER_ARM, armsBySession, defaultClassifier } from '../cost-per-task.mjs';
import { loadLogs } from '../shadow-report.mjs';
import { blocks, listTranscripts, projectRoots, readEntries } from '../lib/transcript.mjs';
import { costOf } from '../lib/prices.mjs';
import { dataDir, isMain, loadImpl, percentile, round } from '../lib/util.mjs';
import { IMAGE_MAX_EDGE, IMAGE_TOKENS_CAP, attachSpend, bootstrap, mulberry32, pointEstimates, scanSession, sessionStats, summarize, toolSummary } from './metrics.mjs';

const USAGE = `usage: report.mjs --workspace name=cwd[,cwd...] [...] [--from iso] [--to iso] [--projects-root dir ...]
  [--ab feature[,feature]] [--labels file] [--classifier module] [--no-classify] [--concurrency N]
  [--data dir] [--out dir] [--boot N] [--seed N] [--min-tasks N] [--json]
       report.mjs --browser (--workspace name=cwd[,cwd...] | --all-projects) [--from iso] [--to iso] [--projects-root dir ...] [--out dir] [--json]`;

export function parseArgs(argv) {
  const a = { workspace: [], 'projects-root': [], from: null, to: null, ab: [], labels: null, classifier: null, classify: true,
    concurrency: 6, data: dataDir(), out: null, boot: 2000, seed: 1, 'min-tasks': MIN_TASKS_PER_ARM, json: false, browser: false, 'all-projects': false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i].replace(/^--/, '');
    if (k === 'no-classify') { a.classify = false; continue; }
    if (k === 'json') { a.json = true; continue; }
    if (k === 'browser' || k === 'all-projects') { a[k] = true; continue; }
    if (!(k in a)) throw new Error(`unknown flag --${k}\n${USAGE}`);
    const v = argv[++i];
    if (v == null) throw new Error(`--${k} needs a value`);
    if (k === 'workspace') a.workspace.push(parseWorkspace(v));
    else if (k === 'projects-root') a['projects-root'].push(v);
    else if (k === 'ab') a.ab.push(...v.split(',').map((s) => s.trim()).filter(Boolean));
    else a[k] = v;
  }
  for (const k of ['concurrency', 'boot', 'seed', 'min-tasks']) a[k] = Number(a[k]);
  return a;
}

function parseWorkspace(v) {
  const eq = v.indexOf('=');
  const cwds = (eq > 0 ? v.slice(eq + 1) : v).split(',').map((s) => s.trim()).filter(Boolean);
  return { name: eq > 0 ? v.slice(0, eq) : path.basename(cwds[0]), cwds };
}

// Main sessions with their subagent files, oldest file first so a forked copy dedupes against its source.
export function sessionsOf(workspaces, roots) {
  const out = new Map();
  for (const ws of workspaces) {
    for (const f of listTranscripts(ws.cwds, roots)) {
      const sid = f.session.split('/')[0];
      const key = `${ws.name}\0${sid}`;
      const s = out.get(key) || out.set(key, { session: sid, workspace: ws.name, file: null, subagents: [] }).get(key);
      if (f.kind === 'main') s.file = f.file;
      else s.subagents.push({ file: f.file });
    }
  }
  const mtime = (s) => { try { return fs.statSync(s.file).mtimeMs; } catch { return 0; } };
  return [...out.values()].filter((s) => s.file).sort((x, y) => mtime(x) - mtime(y));
}

export async function collect({ workspaces, roots = projectRoots(), from = null, to = null, onSession = null }) {
  const seen = new Set();
  const sessions = [];
  const tasks = [];
  const calls = [];
  for (const s of sessionsOf(workspaces, roots)) {
    const r = await scanSession(s, { seen, from, to });
    onSession?.(r);
    if (!r.tasks.length) continue;
    sessions.push(r.session);
    tasks.push(...r.tasks);
    calls.push(...r.calls);
  }
  return { sessions, tasks, calls };
}

// Labels each task by its next prompt; a cache keyed by the next prompt's uuid makes reruns free.
export async function label(tasks, classifier, { cache = {}, concurrency = 6, threshold = CORRECTION_THRESHOLD } = {}) {
  const todo = tasks.filter((t) => t.next_prompt != null && !(t.next_id in cache));
  let i = 0;
  let errors = 0;
  const worker = async () => {
    while (i < todo.length) {
      const t = todo[i++];
      try {
        const s = await classifier.classify(t.next_prompt);
        cache[t.next_id] = { correction: s.correction, user_rejected: s.user_rejected, quality: s.quality };
      } catch {
        errors++;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  for (const t of tasks) {
    const c = t.next_id != null ? cache[t.next_id] : null;
    t.correction = c ? c.correction : null;
    t.success = c && Number.isFinite(c.correction) ? !(c.correction > threshold) : null;
  }
  return { cache, classified: todo.length - errors, errors };
}

function statsBySession(sessions, tasks, keep = () => true) {
  const byS = new Map();
  for (const t of tasks) if (keep(t)) (byS.get(t.session) || byS.set(t.session, []).get(t.session)).push(t);
  return sessions.filter((s) => byS.has(s.session)).map((s) => sessionStats(s, byS.get(s.session)));
}

export function aggregate({ sessions, tasks, calls }, { boot = 2000, seed = 1 } = {}) {
  const opts = { B: boot, seed };
  const workspaces = {};
  for (const ws of [...new Set(sessions.map((s) => s.workspace))].sort()) {
    workspaces[ws] = summarize(statsBySession(sessions.filter((s) => s.workspace === ws), tasks), opts);
  }
  return {
    overall: summarize(statsBySession(sessions, tasks), opts),
    workspaces,
    price_unknown_tasks: tasks.filter((t) => t.price_unknown).length,
    tools: toolSummary(calls),
  };
}

// Arm per session for a feature: the hook's own shadow log first, else the same hash the hook uses.
export function armOf(feature, session, logged) {
  const a = logged?.[feature]?.[session];
  if (a) return { arm: a, source: 'log' };
  return { arm: abBucket(feature, session) ? 'live' : 'shadow', source: 'hash' };
}

export function abReport({ sessions, tasks }, features, { logged = {}, boot = 2000, seed = 1, minTasks = MIN_TASKS_PER_ARM } = {}) {
  const out = {};
  for (const feature of features) {
    const arms = { live: [], shadow: [] };
    const sources = { log: 0, hash: 0 };
    for (const s of sessions) {
      const { arm, source } = armOf(feature, s.session, logged);
      if (!(arm in arms)) continue;
      arms[arm].push(s);
      sources[source]++;
    }
    const stats = Object.fromEntries(Object.entries(arms).map(([k, ss]) => [k, statsBySession(ss, tasks)]));
    const row = { sources };
    for (const k of Object.keys(stats)) row[k] = summarize(stats[k], { B: boot, seed });
    row.diff = diffCI(stats.live, stats.shadow, { B: boot, seed });
    row.verdict = verdict(row.live, row.shadow, minTasks);
    out[feature] = row;
  }
  return out;
}

// Live minus shadow, each arm resampled by session on its own.
export function diffCI(a, b, { B = 2000, seed = 1 } = {}) {
  const keys = ['cost_per_success', 'cost_per_task', 'success_rate', 'turns_per_task', 'peak_context', 'compactions'];
  const pa = pointEstimates(a);
  const pb = pointEstimates(b);
  const rnd = mulberry32(seed);
  const draws = Object.fromEntries(keys.map((k) => [k, []]));
  if (a.length && b.length) {
    const pick = (xs) => Array.from({ length: xs.length }, () => xs[Math.floor(rnd() * xs.length)]);
    for (let i = 0; i < B; i++) {
      const ea = pointEstimates(pick(a));
      const eb = pointEstimates(pick(b));
      for (const k of keys) if (ea[k] != null && eb[k] != null) draws[k].push(ea[k] - eb[k]);
    }
  }
  const pct = (xs, p) => { const s = [...xs].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))] : null; };
  return Object.fromEntries(keys.map((k) => [k, {
    value: pa[k] != null && pb[k] != null ? pa[k] - pb[k] : null,
    lo: pct(draws[k], 2.5),
    hi: pct(draws[k], 97.5),
  }]));
}

// The go-live rule of the ab mode: enough tasks, cheaper per success, success not worse.
export function verdict(live, shadow, minTasks = MIN_TASKS_PER_ARM) {
  if (!live || !shadow || live.known < minTasks || shadow.known < minTasks) return 'not enough tasks';
  const cheaper = live.cost_per_success.value != null && shadow.cost_per_success.value != null && live.cost_per_success.value < shadow.cost_per_success.value;
  const notWorse = live.success_rate.value != null && shadow.success_rate.value != null && live.success_rate.value >= shadow.success_rate.value;
  return cheaper && notWorse ? 'go-live' : 'hold';
}

const fmt = (x, d = 3) => (x == null ? '–' : Math.abs(x) >= 1000 ? Math.round(x).toLocaleString('en-US') : String(round(x, d)));
const ci = (m, d) => (m ? `${fmt(m.value, d)} [${fmt(m.lo, d)}, ${fmt(m.hi, d)}]` : '–');

export function markdown(agg, ab = {}) {
  const rows = [['overall', agg.overall], ...Object.entries(agg.workspaces)];
  const out = [
    '| scope | sessions | tasks | known | $/task (all) | $/task (known) | $/success | success rate | turns/task | subagents/task | subagent $/task | peak context | compactions/session |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
  ];
  for (const [name, s] of rows) {
    out.push(`| ${name} | ${s.sessions} | ${s.tasks} | ${s.known} | ${ci(s.usd_per_task)} | ${ci(s.cost_per_task)} | ${ci(s.cost_per_success)} | ${ci(s.success_rate)} | ${ci(s.turns_per_task, 1)} | ${ci(s.subagents_per_task)} | ${ci(s.subagent_usd_per_task)} | ${ci(s.peak_context, 0)} | ${ci(s.compactions, 2)} |`);
  }
  const tools = Object.entries(agg.tools).filter(([, t]) => t.system_one);
  if (tools.length) {
    out.push('', '| tool | calls | errors | kept out (tokens) | unknown counterfactual | $ | p50 ms | p95 ms |', '|---|---|---|---|---|---|---|---|');
    for (const [k, t] of tools) out.push(`| ${k} | ${t.calls} | ${t.errors} | ${fmt(t.kept_out_tokens, 0)} | ${t.unknown_counterfactual} | ${fmt(t.usd, 4)} | ${fmt(t.ms_p50, 0)} | ${fmt(t.ms_p95, 0)} |`);
  }
  for (const [f, r] of Object.entries(ab)) {
    out.push('', `A/B ${f}: ${r.verdict} (arms from log ${r.sources.log}, hash ${r.sources.hash} sessions)`);
    out.push(`- live: ${r.live.known} known tasks, $/success ${ci(r.live.cost_per_success)}, success ${ci(r.live.success_rate)}`);
    out.push(`- shadow: ${r.shadow.known} known tasks, $/success ${ci(r.shadow.cost_per_success)}, success ${ci(r.shadow.success_rate)}`);
    out.push(`- live − shadow: $/success ${ci(r.diff.cost_per_success)}, success ${ci(r.diff.success_rate)}`);
  }
  return out.join('\n');
}

const jsonl = (file, rows) => fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''));

// Browser metrics: what Claude in Chrome tool calls and screenshots cost in a session.
const CHROME = /^mcp__claude-in-chrome__/;
const CLICKS = new Set(['left_click', 'right_click', 'double_click', 'triple_click', 'middle_click']);
const SHOTS = new Set(['screenshot', 'zoom']);
const SIZE_IN_TEXT = /\((\d+)x(\d+)[,)]/;

export function base64Size(data) {
  try {
    const buf = Buffer.from(String(data).slice(0, 90000), 'base64');
    if (buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      for (let i = 2; i + 9 < buf.length;) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
        i += 2 + buf.readUInt16BE(i + 2);
      }
    }
  } catch { /* unreadable header */ }
  return null;
}

// Same rule as the vision docs: long edge cut to 1568 px, then w*h/750, capped.
export function pixelTokens(w, h) {
  if (!w || !h) return IMAGE_TOKENS_CAP;
  const k = Math.min(1, IMAGE_MAX_EDGE / Math.max(w, h));
  return Math.min(IMAGE_TOKENS_CAP, Math.round((w * k * h * k) / 750));
}

const shortName = (name) => name.slice(name.includes('__') ? name.lastIndexOf('__') + 2 : 0);

// One entry per Chrome action; browser_batch carries several.
export function chromeActions(name, input = {}) {
  const one = (tool, i) => ({ tool, action: tool === 'computer' ? i.action || 'unknown' : null, ref: i.ref != null, coord: Array.isArray(i.coordinate), scale: i.scale });
  if (shortName(name) === 'browser_batch') return (input.actions || []).map((a) => one(shortName(String(a.name || 'unknown')), a.input || {}));
  return [one(shortName(name), input)];
}

// Images in one tool result; size comes from the "(WxH" text next to it, else the file header.
export function resultImages(content) {
  if (!Array.isArray(content)) return [];
  const out = [];
  let label = null;
  let size = null;
  for (const x of content) {
    if (x?.type === 'text') {
      const t = x.text || '';
      const l = /^\[(\w+)(?::(\w+))?\]/.exec(t);
      if (l) label = l[2] ? `${l[1]}:${l[2]}` : l[1];
      const m = SIZE_IN_TEXT.exec(t);
      if (m) size = { w: Number(m[1]), h: Number(m[2]) };
    } else if (x?.type === 'image') {
      const s = size || base64Size(x.source?.data);
      out.push({ w: s?.w ?? null, h: s?.h ?? null, tokens: pixelTokens(s?.w, s?.h), label });
      size = null;
    }
  }
  return out;
}

// One transcript file: its priced calls, Chrome actions, and images with the call index they entered the context at.
export async function scanBrowserFile(file, { seen = new Set(), from = null, to = null } = {}) {
  const t0 = from ? Date.parse(from) : -Infinity;
  const t1 = to ? Date.parse(to) : Infinity;
  const msgs = [];
  const byId = new Map();
  const uses = new Map();
  const images = [];
  const actions = [];
  const compactAt = [];
  for await (const o of readEntries(file)) {
    const ts = Date.parse(o.timestamp);
    if (!Number.isFinite(ts) || ts >= t1 || ts < t0) continue;
    if (o.type === 'user') {
      if (o.isCompactSummary) { compactAt.push(msgs.length); continue; }
      for (const b of blocks(o)) {
        const u = b.type === 'tool_result' ? uses.get(b.tool_use_id) : null;
        if (!u || u.done) continue;
        u.done = true;
        for (const im of resultImages(b.content)) images.push({ ...im, at: u.at, tool: u.tool, action: im.label || u.action });
      }
      continue;
    }
    if (!o.message?.usage || o.message.model === '<synthetic>') continue;
    const id = o.message.id || o.requestId || o.uuid;
    let m = byId.get(id);
    if (m) {
      for (const k of Object.keys(m.usage)) m.usage[k] = Math.max(m.usage[k] || 0, o.message.usage[k] || 0);
    } else if (!seen.has(`m:${id}`)) {
      m = { id, model: o.message.model, usage: { ...o.message.usage } };
      byId.set(id, m);
      msgs.push(m);
    } else continue;
    const at = msgs.indexOf(m);
    for (const b of blocks(o)) {
      if (b.type !== 'tool_use' || !CHROME.test(b.name || '') || uses.has(b.id) || seen.has(`u:${b.id}`)) continue;
      const acts = chromeActions(b.name, b.input);
      uses.set(b.id, { at, tool: shortName(b.name), action: acts.length === 1 ? acts[0].action : null, done: false });
      actions.push(...acts);
    }
  }
  for (const id of byId.keys()) seen.add(`m:${id}`);
  for (const id of uses.keys()) seen.add(`u:${id}`);
  const rows = msgs.map((m) => {
    const u = m.usage;
    return { model: m.model, context: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0), usd: costOf(m.model, u).usd };
  });
  return { rows, images, actions, compactAt };
}

const rate = (model, key) => costOf(model, { [key]: 1e6 }).usd / 1e6;

// Session facts from its threads: the main file first, then subagent files.
export function browserSession(threads, { session, workspace }) {
  const actions = threads.flatMap((t) => t.actions);
  if (!actions.length) return null;
  const tools = {};
  const acts = {};
  const clicks = { ref: 0, coordinate: 0, other: 0 };
  let screenshots = 0;
  let scaled = 0;
  for (const a of actions) {
    tools[a.tool] = (tools[a.tool] || 0) + 1;
    if (a.action) acts[`${a.tool}:${a.action}`] = (acts[`${a.tool}:${a.action}`] || 0) + 1;
    if (a.tool !== 'computer') continue;
    if (CLICKS.has(a.action)) clicks[a.ref ? 'ref' : a.coord ? 'coordinate' : 'other']++;
    if (SHOTS.has(a.action)) { screenshots++; if (a.scale != null && Number(a.scale) < 1) scaled++; }
  }
  let images = 0;
  let imageTokens = 0;
  let readUsd = 0;
  let writeUsd = 0;
  let sessionUsd = 0;
  const byAction = {};
  for (const t of threads) {
    sessionUsd += t.rows.reduce((s, r) => s + r.usd, 0);
    for (const im of t.images) {
      images++;
      imageTokens += im.tokens;
      const k = im.action || im.tool;
      byAction[k] = (byAction[k] || 0) + 1;
      const end = t.compactAt.find((c) => c > im.at) ?? t.rows.length;
      for (let j = im.at + 1; j < end; j++) {
        readUsd += im.tokens * rate(t.rows[j].model, 'cache_read_input_tokens');
        if (j === im.at + 1) writeUsd += im.tokens * rate(t.rows[j].model, 'cache_creation_input_tokens');
      }
    }
  }
  const main = threads[0];
  let peak = null;
  let atPeak = 0;
  if (main.rows.length) {
    let p = 0;
    main.rows.forEach((r, i) => { if (r.context >= main.rows[p].context) p = i; });
    peak = main.rows[p].context;
    const floor = Math.max(0, ...main.compactAt.filter((c) => c <= p));
    for (const im of main.images) if (im.at >= floor && im.at < p) atPeak += im.tokens;
  }
  return {
    session, workspace, chrome_calls: actions.length, tools, actions: acts,
    images, screenshots, scaled_screenshots: scaled, images_by_action: byAction,
    clicks_ref: clicks.ref, clicks_coordinate: clicks.coordinate,
    image_tokens: imageTokens, peak_context: peak, image_tokens_at_peak: atPeak, context_share: peak ? atPeak / peak : null,
    image_cache_read_usd: readUsd, image_cache_write_usd: writeUsd, session_usd: sessionUsd,
  };
}

// Every main session under the roots with its subagent files, oldest first so a forked copy dedupes against its source.
export function browserFiles(roots) {
  const out = new Map();
  const seen = new Set();
  for (const root of roots) {
    for (const d of fs.readdirSync(root, { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      const dir = path.join(root, d.name);
      const add = (file, sid, main) => {
        const real = fs.realpathSync(file);
        if (seen.has(real)) return;
        seen.add(real);
        const key = `${d.name}\0${sid}`;
        const s = out.get(key) || out.set(key, { workspace: d.name, session: sid, file: null, subs: [] }).get(key);
        if (main) s.file = real;
        else s.subs.push(real);
      };
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.isFile() && e.name.endsWith('.jsonl')) add(path.join(dir, e.name), e.name.slice(0, -6), true);
        const sub = path.join(dir, e.name, 'subagents');
        if (e.isDirectory() && fs.existsSync(sub)) for (const f of fs.readdirSync(sub)) if (f.endsWith('.jsonl')) add(path.join(sub, f), e.name, false);
      }
    }
  }
  const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
  return [...out.values()].filter((s) => s.file).sort((x, y) => mtime(x.file) - mtime(y.file));
}

export async function browserCollect(files, { from = null, to = null, onSession = null } = {}) {
  const seen = new Set();
  const sessions = [];
  let n = 0;
  for (const f of files) {
    const threads = [await scanBrowserFile(f.file, { seen, from, to })];
    for (const s of f.subs) threads.push(await scanBrowserFile(s, { seen, from, to }));
    n++;
    onSession?.(n);
    const row = browserSession(threads, f);
    if (row) sessions.push(row);
  }
  return { sessions, scanned: n };
}

const total = (xs, k) => xs.reduce((s, x) => s + (x[k] || 0), 0);
const merged = (xs, k) => xs.reduce((o, x) => { for (const [a, n] of Object.entries(x[k])) o[a] = (o[a] || 0) + n; return o; }, {});

function ratioCI(ss, num, den, { B = 2000, seed = 1 } = {}) {
  const ratio = (xs) => { const d = total(xs, den); return d ? total(xs, num) / d : null; };
  const rnd = mulberry32(seed);
  const draws = [];
  for (let i = 0; i < B && ss.length; i++) {
    const r = ratio(Array.from({ length: ss.length }, () => ss[Math.floor(rnd() * ss.length)]));
    if (r != null) draws.push(r);
  }
  return { value: ratio(ss), lo: draws.length ? percentile(draws, 2.5) : null, hi: draws.length ? percentile(draws, 97.5) : null };
}

export function browserSummary(ss, opts = {}) {
  const shares = ss.filter((s) => s.images && s.context_share != null).map((s) => s.context_share);
  const rows = ss.map((s) => ({ ...s, image_usd: s.image_cache_read_usd + s.image_cache_write_usd }));
  const images = total(ss, 'images');
  return {
    sessions: ss.length,
    chrome_calls: total(ss, 'chrome_calls'),
    tools: merged(ss, 'tools'),
    actions: merged(ss, 'actions'),
    images,
    images_by_action: merged(ss, 'images_by_action'),
    screenshots: total(ss, 'screenshots'),
    scaled_screenshots: total(ss, 'scaled_screenshots'),
    clicks_ref: total(ss, 'clicks_ref'),
    clicks_coordinate: total(ss, 'clicks_coordinate'),
    image_tokens: total(ss, 'image_tokens'),
    mean_image_tokens: images ? total(ss, 'image_tokens') / images : null,
    images_per_session: { mean: ss.length ? images / ss.length : null, median: percentile(ss.map((s) => s.images), 50), p90: percentile(ss.map((s) => s.images), 90), max: ss.length ? Math.max(...ss.map((s) => s.images)) : null },
    context_share: { mean: shares.length ? shares.reduce((a, b) => a + b, 0) / shares.length : null, median: percentile(shares, 50), p90: percentile(shares, 90), max: shares.length ? Math.max(...shares) : null },
    image_cache_read_usd: total(ss, 'image_cache_read_usd'),
    image_cache_write_usd: total(ss, 'image_cache_write_usd'),
    session_usd: total(ss, 'session_usd'),
    image_share_of_cost: ratioCI(rows, 'image_usd', 'session_usd', opts),
  };
}

// Ceiling: a screenshot at a quarter of its tokens saves 75% of what its tokens cost to write and re-read.
export function quarterCeiling(s) {
  const imageUsd = s.image_cache_read_usd + s.image_cache_write_usd;
  return { saved_usd: 0.75 * imageUsd, saved_share: s.session_usd ? (0.75 * imageUsd) / s.session_usd : null };
}

export function browserAggregate({ sessions, scanned }, opts = {}) {
  const workspaces = {};
  for (const w of [...new Set(sessions.map((s) => s.workspace))].sort()) workspaces[w] = browserSummary(sessions.filter((s) => s.workspace === w), opts);
  const overall = browserSummary(sessions, opts);
  return { scanned_sessions: scanned, overall, ceiling_quarter: quarterCeiling(overall), workspaces };
}

const pct = (x) => (x == null ? '-' : `${round(x * 100, 1)}%`);
const usd = (x) => (x == null ? '-' : `$${round(x, 2)}`);
const num = (x) => (x == null ? '-' : String(round(x, 0)));

export function browserMarkdown(agg) {
  const o = agg.overall;
  const out = [
    `Chrome sessions: ${o.sessions} of ${agg.scanned_sessions} scanned; ${o.chrome_calls} Chrome actions, ${o.images} images (${num(o.image_tokens)} estimated tokens, ${num(o.mean_image_tokens)} each).`,
    '',
    '| scope | sessions | actions | images | images per session (median / p90) | image share of context at peak (median) | image cache cost | session cost | image share of cost [95% CI] | clicks by coordinate / by ref | scaled screenshots |',
    '|---|---|---|---|---|---|---|---|---|---|---|',
  ];
  for (const [name, s] of [['overall', o], ...Object.entries(agg.workspaces)]) {
    const c = s.image_share_of_cost;
    out.push(`| ${name} | ${s.sessions} | ${s.chrome_calls} | ${s.images} | ${num(s.images_per_session.median)} / ${num(s.images_per_session.p90)} | ${pct(s.context_share.median)} | ${usd(s.image_cache_read_usd + s.image_cache_write_usd)} | ${usd(s.session_usd)} | ${pct(c.value)} [${pct(c.lo)}, ${pct(c.hi)}] | ${s.clicks_coordinate} / ${s.clicks_ref} | ${s.scaled_screenshots} of ${s.screenshots} |`);
  }
  out.push('', '| Chrome tool | calls |', '|---|---|');
  for (const [k, n] of Object.entries(o.tools).sort((a, b) => b[1] - a[1])) out.push(`| ${k} | ${n} |`);
  out.push('', '| computer action | calls |', '|---|---|');
  for (const [k, n] of Object.entries(o.actions).sort((a, b) => b[1] - a[1])) out.push(`| ${k.replace(/^computer:/, '')} | ${n} |`);
  out.push('', `Ceiling if each screenshot cost a quarter: ${usd(agg.ceiling_quarter.saved_usd)} saved, ${pct(agg.ceiling_quarter.saved_share)} of Chrome-session cost.`);
  return out.join('\n');
}

async function browserMain(a) {
  const roots = projectRoots(a['projects-root']);
  let files;
  if (a['all-projects']) files = browserFiles(roots);
  else {
    if (!a.workspace.length) { console.error(USAGE); process.exit(2); }
    files = sessionsOf(a.workspace, roots).map((s) => ({ workspace: s.workspace, session: s.session, file: s.file, subs: s.subagents.map((x) => x.file) }));
  }
  const data = await browserCollect(files, { from: a.from, to: a.to, onSession: (n) => { if (n % 200 === 0) console.error(`scanned ${n} sessions`); } });
  const agg = browserAggregate(data, { B: a.boot, seed: a.seed });
  agg.window = { from: a.from, to: a.to };
  if (a.out) {
    fs.mkdirSync(a.out, { recursive: true });
    jsonl(path.join(a.out, 'browser-sessions.jsonl'), data.sessions);
    fs.writeFileSync(path.join(a.out, 'browser-aggregates.json'), JSON.stringify(agg, null, 2));
  }
  console.log(a.json ? JSON.stringify(agg, null, 2) : browserMarkdown(agg));
}

async function main(argv) {
  const a = parseArgs(argv);
  if (a.browser) return browserMain(a);
  if (!a.workspace.length) { console.error(USAGE); process.exit(2); }
  const roots = projectRoots(a['projects-root']);
  let n = 0;
  const data = await collect({ workspaces: a.workspace, roots, from: a.from, to: a.to, onSession: () => { if (++n % 200 === 0) console.error(`scanned ${n} sessions`); } });
  console.error(`${data.sessions.length} sessions, ${data.tasks.length} tasks, ${data.tasks.filter((t) => t.next_prompt != null).length} with a next prompt`);
  const labelsFile = a.labels || (a.out ? path.join(a.out, 'labels.json') : null);
  let cache = {};
  try { if (labelsFile) cache = JSON.parse(fs.readFileSync(labelsFile, 'utf8')); } catch { /* first run */ }
  let labelled = null;
  if (a.classify) {
    const classifier = a.classifier ? await loadImpl(a.classifier) : await defaultClassifier();
    labelled = await label(data.tasks, classifier, { cache, concurrency: a.concurrency });
  } else {
    labelled = await label(data.tasks, { classify: async () => { throw new Error('off'); } }, { cache, concurrency: 1 });
  }
  const { calls: providerRows, shadow } = loadLogs(a.data, null);
  attachSpend(data.calls, providerRows);
  const agg = aggregate(data, { boot: a.boot, seed: a.seed });
  agg.window = { from: a.from, to: a.to };
  agg.labels = { classified: labelled.classified, errors: labelled.errors, cached: Object.keys(cache).length };
  const ab = a.ab.length ? abReport(data, a.ab, { logged: armsBySession(shadow), boot: a.boot, seed: a.seed, minTasks: a['min-tasks'] }) : {};
  if (a.ab.length) agg.ab = ab;
  if (a.out) {
    fs.mkdirSync(a.out, { recursive: true });
    jsonl(path.join(a.out, 'sessions.jsonl'), data.sessions);
    jsonl(path.join(a.out, 'tasks.jsonl'), data.tasks.map(({ next_prompt, ...t }) => t));
    jsonl(path.join(a.out, 'tools.jsonl'), data.calls);
    fs.writeFileSync(path.join(a.out, 'aggregates.json'), JSON.stringify(agg, null, 2));
    if (labelsFile) fs.writeFileSync(labelsFile, JSON.stringify(cache));
  }
  console.log(a.json ? JSON.stringify(agg, null, 2) : markdown(agg, ab));
}

if (isMain(import.meta.url)) await main(process.argv.slice(2));

export { bootstrap };
