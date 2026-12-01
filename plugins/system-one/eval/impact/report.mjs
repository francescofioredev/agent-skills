#!/usr/bin/env node
// Impact metrics for any window, per workspace and overall, with bootstrap intervals and per-arm A/B verdicts.
import fs from 'node:fs';
import path from 'node:path';
import { abBucket } from '../../lib/config.mjs';
import { CORRECTION_THRESHOLD, MIN_TASKS_PER_ARM, armsBySession, defaultClassifier } from '../cost-per-task.mjs';
import { loadLogs } from '../shadow-report.mjs';
import { listTranscripts, projectRoots } from '../lib/transcript.mjs';
import { dataDir, isMain, loadImpl, round } from '../lib/util.mjs';
import { attachSpend, bootstrap, mulberry32, pointEstimates, scanSession, sessionStats, summarize, toolSummary } from './metrics.mjs';

const USAGE = `usage: report.mjs --workspace name=cwd[,cwd...] [...] [--from iso] [--to iso] [--projects-root dir ...]
  [--ab feature[,feature]] [--labels file] [--classifier module] [--no-classify] [--concurrency N]
  [--data dir] [--out dir] [--boot N] [--seed N] [--min-tasks N] [--json]`;

export function parseArgs(argv) {
  const a = { workspace: [], 'projects-root': [], from: null, to: null, ab: [], labels: null, classifier: null, classify: true,
    concurrency: 6, data: dataDir(), out: null, boot: 2000, seed: 1, 'min-tasks': MIN_TASKS_PER_ARM, json: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i].replace(/^--/, '');
    if (k === 'no-classify') { a.classify = false; continue; }
    if (k === 'json') { a.json = true; continue; }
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

async function main(argv) {
  const a = parseArgs(argv);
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
