#!/usr/bin/env node
// Browser benchmark: each task page served on localhost, `claude -p --chrome` per arm, graded from the answer line and the server's record.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { args, callsBetween, isMain, readJsonl, round } from '../lib/util.mjs';
import { mulberry32 } from '../impact/metrics.mjs';
import { childEnv, estimateByModel, markdownEstimate, modeEnv } from '../impact/bench/bench.mjs';
import { grade } from '../impact/bench/graders.mjs';
import { GUARDED, allowedOrigins } from './guard.mjs';
import { serve } from './server.mjs';
import { PILOT, TASKS, promptOf, taskById } from './tasks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PLUGIN = path.resolve(HERE, '../..');
export const SKILL = path.resolve(PLUGIN, '../../skills/browser-lean');
const GUARD = path.join(HERE, 'guard.mjs');
const CHROME_PREFIX = 'mcp__claude-in-chrome__';
export const ARMS = ['off', 'skill', 'skill+hook'];

export const FLAGS = {
  list: false, estimate: false, 'dry-run': false, json: false,
  tasks: '', arms: ARMS.join(','), runs: '1', out: '', work: '', model: 'sonnet', models: '', 'max-budget-usd': '0.5', 'max-total-usd': '0',
  modes: 'browse=live', tools: 'Read,Grep,Glob,Skill,ToolSearch', rows: '', timeout: '300', claude: 'claude',
  plugin: PLUGIN, skill: SKILL, seed: '1', boot: '2000', settle: '10', 'close-tabs': 'page',
};

// `--tasks pilot` or a list of ids, mixable.
export function selectTasks(spec) {
  if (!spec) return TASKS;
  return [...new Set(spec.split(',').map((s) => s.trim()).filter(Boolean).flatMap((id) => (id === 'pilot' ? PILOT : [id]))
    .map((id) => taskById(id) ?? (() => { throw new Error(`unknown task ${id}`); })()))];
}

export const modelsOf = (o) => (o.models || o.model).split(',').map((s) => s.trim()).filter(Boolean);
export const armsOf = (o) => o.arms.split(',').map((s) => s.trim()).filter(Boolean).map((a) => (ARMS.includes(a) ? a : (() => { throw new Error(`unknown arm ${a}`); })()));

export function plan(o) {
  const tasks = selectTasks(o.tasks);
  const arms = armsOf(o);
  const jobs = [];
  for (let r = 1; r <= Number(o.runs); r++) for (const model of modelsOf(o)) for (const t of tasks) for (const arm of arms) jobs.push({ task: t, arm, run: r, model, key: `${t.id}.${arm}.${model}.${r}` });
  return jobs;
}

// Every arm gets this plugin dir: the origin guard always, the skill on skill arms, since --restricted ignores project and --add-dir skills.
export function benchWrapper(dest, origin, skillDir = null) {
  allowedOrigins(origin);
  const site = new URL(origin).origin;
  if (skillDir && !fs.existsSync(path.join(skillDir, 'SKILL.md'))) throw new Error(`no SKILL.md in ${skillDir}`);
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(path.join(dest, '.claude-plugin'), { recursive: true });
  fs.writeFileSync(path.join(dest, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'bench-skills', version: '0.0.0', description: 'Benchmark wrapper: origin guard and one skill.' }));
  fs.copyFileSync(GUARD, path.join(dest, 'guard.mjs'));
  // `|| exit 2` blocks the call if the guard cannot run at all.
  const command = `node "\${CLAUDE_PLUGIN_ROOT}/guard.mjs" '${site}/' || exit 2`;
  const matcher = `${CHROME_PREFIX}(${GUARDED.join('|')})`;
  fs.mkdirSync(path.join(dest, 'hooks'));
  fs.writeFileSync(path.join(dest, 'hooks', 'hooks.json'), JSON.stringify({ hooks: { PreToolUse: [{ matcher, hooks: [{ type: 'command', command, timeout: 10 }] }] } }, null, 2));
  if (skillDir) fs.cpSync(skillDir, path.join(dest, 'skills', path.basename(skillDir)), { recursive: true });
  return dest;
}

export function claudeArgs(prompt, arm, o, model, wrap) {
  const a = ['-p', prompt, '--chrome', '--output-format', 'stream-json', '--verbose', '--no-session-persistence',
    '--restricted', '--permission-mode', 'dontAsk', '--model', model, '--max-budget-usd', String(o['max-budget-usd']),
    '--tools', o.tools, '--allowedTools', `${o.tools},${CHROME_PREFIX.replace(/__$/, '')}`, '--plugin-dir', wrap];
  if (arm === 'skill+hook') a.push('--plugin-dir', o.plugin);
  return a;
}

// Pixel size from a base64 PNG or JPEG header; null when neither.
export function imageSize(b64) {
  const buf = Buffer.from(String(b64).slice(0, 200000), 'base64');
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
      i += 2 + buf.readUInt16BE(i + 2);
    }
  }
  return null;
}

// Image token estimate per the vision docs: tokens ≈ width × height / 750.
export const imageTokens = ({ w, h }) => Math.round((w * h) / 750);

const CLICKS = new Set(['left_click', 'right_click', 'double_click', 'triple_click']);

function images(content, out = []) {
  if (Array.isArray(content)) for (const c of content) images(c, out);
  else if (content && typeof content === 'object') {
    if (content.type === 'image' && content.source?.data) out.push(content.source.data);
    else if (content.content) images(content.content, out);
  }
  return out;
}

const textOf = (content) => (typeof content === 'string' ? content : Array.isArray(content) ? content.map((c) => (c?.type === 'text' ? c.text : '')).join('\n') : '');

// Reads a stream-json transcript: chrome tool use, screenshots and their sizes, clicks by ref or coordinate, and the result.
export function parseStream(lines) {
  const s = {
    plugins: [], mcp: [], tools: {}, chrome: {}, screenshots: 0, screenshots_scaled: 0, clicks_ref: 0, clicks_coord: 0,
    read_page: 0, read_page_interactive: 0, find: 0, get_page_text: 0, form_input: 0, navs: [], skill_used: false,
    image_count: 0, image_px: 0, image_tokens_est: 0, images_measured: 0, chrome_errors: 0, result: null, text: '',
  };
  const chromeIds = new Set();
  const action = (name, input = {}) => {
    s.chrome[name] = (s.chrome[name] ?? 0) + 1;
    if (name === 'computer') {
      if (input.action === 'screenshot') { s.screenshots++; if (input.scale != null && Number(input.scale) < 1) s.screenshots_scaled++; }
      if (CLICKS.has(input.action)) { if (input.ref) s.clicks_ref++; else s.clicks_coord++; }
    }
    if (name === 'read_page') { s.read_page++; if (input.filter === 'interactive') s.read_page_interactive++; }
    if (name === 'find') s.find++;
    if (name === 'get_page_text') s.get_page_text++;
    if (name === 'form_input') s.form_input++;
    if (name === 'navigate' && input.url) s.navs.push(String(input.url));
    if (name === 'tabs_create_mcp' && input.url) s.navs.push(String(input.url));
    if (name === 'browser_batch') for (const a of input.actions ?? []) action(String(a.name ?? '').replace(CHROME_PREFIX, ''), a.input ?? {});
  };
  for (const line of lines) {
    if (!line.trim()) continue;
    let m;
    try { m = JSON.parse(line); } catch { continue; }
    if (m.type === 'system' && m.subtype === 'init') {
      s.plugins = (m.plugins ?? []).map((p) => p.name ?? String(p));
      s.mcp = (m.mcp_servers ?? []).map((x) => `${x.name}:${x.status}`);
    }
    for (const c of m.message?.content ?? []) {
      if (c.type === 'tool_use') {
        s.tools[c.name] = (s.tools[c.name] ?? 0) + 1;
        if (c.name === 'Skill' && /browser-lean/.test(JSON.stringify(c.input ?? {}))) s.skill_used = true;
        if (c.name.startsWith(CHROME_PREFIX)) { chromeIds.add(c.id); action(c.name.slice(CHROME_PREFIX.length), c.input ?? {}); }
      }
      if (c.type === 'tool_result' && chromeIds.has(c.tool_use_id)) {
        if (c.is_error) s.chrome_errors++;
        for (const b64 of images(c.content)) {
          s.image_count++;
          const size = imageSize(b64);
          if (size) { s.images_measured++; s.image_px += size.w * size.h; s.image_tokens_est += imageTokens(size); }
        }
        // Some results report the screenshot size in text only.
        const t = textOf(c.content);
        const wh = t.match(/\b(\d{3,4})\s*[x×]\s*(\d{3,4})\b/);
        if (wh && !images(c.content).length && /screenshot/i.test(t)) { s.image_count++; s.image_px += wh[1] * wh[2]; s.image_tokens_est += imageTokens({ w: +wh[1], h: +wh[2] }); }
      }
    }
    if (m.type === 'result') { s.result = m; s.text = m.result ?? ''; }
  }
  return s;
}

// Success needs every grader the task defines: the answer line, the recorded page state, or both.
export function gradeRun(task, text, subs) {
  const g = task.grade.answer ? grade(task.grade.answer, text) : null;
  const why = task.grade.state ? task.grade.state(subs) : null;
  const answer_ok = g ? g.success : true;
  const state_ok = task.grade.state ? why == null : true;
  return { success: answer_ok && state_ok, answer_ok, state_ok, state_why: why, answer_line: g ? g.answer_line : /ANSWER/i.test(text ?? '') };
}

export function rowOf(job, parsed, g, { wall_ms, plugin_usd = 0, exit = 0, url = '', non_browser_requests = 0, tab_closed = null, pages = 0 }) {
  const r = parsed.result ?? {};
  const u = r.usage ?? {};
  const origin = url ? new URL(url).origin : '';
  return {
    task: job.task.id, type: job.task.type, tier: job.task.tier ?? 'base', model: job.model, arm: job.arm, run: job.run,
    success: g.success, answer_ok: g.answer_ok, state_ok: g.state_ok, state_why: g.state_why, answer_line: g.answer_line,
    cost_usd: r.total_cost_usd ?? null, plugin_usd, num_turns: r.num_turns ?? null, duration_ms: r.duration_ms ?? null, wall_ms,
    input_tokens: u.input_tokens ?? null, output_tokens: u.output_tokens ?? null,
    cache_read_tokens: u.cache_read_input_tokens ?? null, cache_creation_tokens: u.cache_creation_input_tokens ?? null,
    total_input_tokens: (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
    screenshots: parsed.screenshots, screenshots_scaled: parsed.screenshots_scaled, image_count: parsed.image_count,
    image_px: parsed.image_px, image_tokens_est: parsed.image_tokens_est, images_measured: parsed.images_measured,
    clicks_ref: parsed.clicks_ref, clicks_coord: parsed.clicks_coord, read_page: parsed.read_page,
    read_page_interactive: parsed.read_page_interactive, find: parsed.find, get_page_text: parsed.get_page_text, form_input: parsed.form_input,
    chrome_tools: parsed.chrome, chrome_errors: parsed.chrome_errors, skill_used: parsed.skill_used,
    navs_off_origin: origin ? parsed.navs.filter((n) => { try { return new URL(n).origin !== origin; } catch { return true; } }).length : 0,
    chrome_connected: parsed.mcp.some((m) => /claude-in-chrome:connected/.test(m)), plugins: parsed.plugins,
    non_browser_requests, tab_closed, pages,
    error: r.is_error ? (r.subtype ?? 'error') : exit ? `exit ${exit}` : null,
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chromeScript = (body) => spawnSync('osascript', ['-e', `tell application "Google Chrome"\nset n to 0\nrepeat with w in windows\n${body}\nend repeat\nreturn n\nend tell`], { encoding: 'utf8', timeout: 10000 });

// The trailing slash keeps port 5173 from matching a tab on 51730.
export const tabMatch = (url) => `(every tab of w whose URL starts with "${new URL(url).origin}/")`;

// Only tabs on this run's own localhost origin; null when Chrome cannot be asked.
function tabsAtOrigin(url, close = false) {
  if (process.platform !== 'darwin') return null;
  const match = tabMatch(url);
  const r = chromeScript(`set n to n + (count of ${match})${close ? `\nclose ${match}` : ''}`);
  const n = Number.parseInt(r.stdout, 10);
  return r.status === 0 && Number.isFinite(n) ? n : null;
}

async function waitTabClosed(server, seconds) {
  for (let t = 0; t < seconds * 2 && !server.tabClosed(); t += 1) await sleep(500);
  if (server.tabClosed()) return true;
  return tabsAtOrigin(server.url) === 0;
}

async function runOne(job, o, outDir) {
  const dir = path.join(o.work, job.key);
  fs.rmSync(dir, { recursive: true, force: true });
  const cwd = path.join(dir, 'cwd');
  const data = path.join(dir, 'data');
  fs.mkdirSync(cwd, { recursive: true });
  fs.mkdirSync(data, { recursive: true });
  const server = serve(job.task);
  await server.ready;
  let wrap;
  try { wrap = benchWrapper(path.join(dir, 'wrap'), server.url, job.arm === 'off' ? null : o.skill); } catch (e) { await server.close(); throw e; }
  const env = childEnv(process.env, { CLAUDE_PLUGIN_DATA: '', SYSTEM_ONE_DATA: data, ...(job.arm === 'skill+hook' ? modeEnv(o.modes) : {}) });
  const raw = path.join(outDir, 'raw', `${job.key}.jsonl`);
  fs.mkdirSync(path.dirname(raw), { recursive: true });
  const start = new Date();
  const code = await new Promise((resolve) => {
    const child = spawn(o.claude, claudeArgs(promptOf(job.task, server.url), job.arm, o, job.model, wrap), { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    const sink = fs.createWriteStream(raw);
    child.stdout.pipe(sink);
    let err = '';
    child.stderr.on('data', (d) => { err += d; });
    const timer = setTimeout(() => child.kill('SIGTERM'), Number(o.timeout) * 1000);
    child.on('close', (c) => {
      clearTimeout(timer);
      if (err.trim()) fs.writeFileSync(path.join(outDir, 'raw', `${job.key}.stderr`), err);
      sink.end(() => resolve(c));
    });
  });
  const end = new Date();
  server.finish();
  let closed = await waitTabClosed(server, Number(o.settle));
  if (!closed && o['close-tabs'] === 'osascript') { tabsAtOrigin(server.url, true); closed = await waitTabClosed(server, 2); }
  const parsed = parseStream(fs.readFileSync(raw, 'utf8').split('\n'));
  const g = gradeRun(job.task, parsed.text, server.subs);
  const plugin_usd = job.arm === 'skill+hook' ? round(callsBetween(data, start, end).reduce((s, c) => s + (Number(c.usd) || 0), 0), 6) : 0;
  const row = rowOf(job, parsed, g, { wall_ms: end - start, plugin_usd, exit: code, url: server.url, non_browser_requests: server.nonBrowserRequests(), tab_closed: closed, pages: server.pagesSeen() });
  await server.close();
  fs.rmSync(dir, { recursive: true, force: true });
  return row;
}

const mean = (xs) => { const v = xs.filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const runUsd = (r) => (r.cost_usd ?? 0) + (r.plugin_usd ?? 0);
const STATS = {
  usd_per_run: runUsd,
  success_rate: (r) => (r.success ? 1 : 0),
  total_input_tokens: (r) => r.total_input_tokens,
  image_tokens_est: (r) => r.image_tokens_est,
  wall_s: (r) => r.wall_ms / 1000,
};

// Per-arm means and each arm's paired difference against off, with a percentile bootstrap over tasks.
export function summarize(rows, { boot = 2000, seed = 1 } = {}) {
  const per = {};
  for (const a of ARMS.filter((x) => rows.some((r) => r.arm === x))) {
    const rs = rows.filter((r) => r.arm === a);
    const ok = rs.filter((r) => r.success);
    per[a] = {
      runs: rs.length, success_rate: round(ok.length / rs.length, 3), usd_per_run: round(mean(rs.map(runUsd)), 4),
      plugin_usd: round(mean(rs.map((r) => r.plugin_usd)), 5), turns: round(mean(rs.map((r) => r.num_turns)), 1),
      total_input_tokens: round(mean(rs.map((r) => r.total_input_tokens)), 0), output_tokens: round(mean(rs.map((r) => r.output_tokens)), 0),
      screenshots: round(mean(rs.map((r) => r.screenshots)), 1), image_tokens_est: round(mean(rs.map((r) => r.image_tokens_est)), 0),
      clicks_ref: round(mean(rs.map((r) => r.clicks_ref)), 1), clicks_coord: round(mean(rs.map((r) => r.clicks_coord)), 1),
      read_page: round(mean(rs.map((r) => r.read_page)), 1), find: round(mean(rs.map((r) => r.find)), 1),
      wall_s: round(mean(rs.map((r) => r.wall_ms)) / 1000, 1),
    };
  }
  const diff = {};
  const tasks = [...new Set(rows.map((r) => r.task))];
  const byTask = (t, a) => rows.filter((r) => r.task === t && r.arm === a);
  for (const arm of Object.keys(per).filter((a) => a !== 'off' && per.off)) {
    const pairs = tasks.map((t) => ({ on: byTask(t, arm), off: byTask(t, 'off') })).filter((p) => p.on.length && p.off.length);
    const rnd = mulberry32(seed);
    for (const [k, f] of Object.entries(STATS)) {
      const d = (ps) => mean(ps.map((p) => mean(p.on.map(f)) - mean(p.off.map(f))));
      const bs = [];
      for (let b = 0; b < boot && pairs.length > 1; b++) bs.push(d(pairs.map(() => pairs[Math.floor(rnd() * pairs.length)])));
      bs.sort((x, y) => x - y);
      (diff[arm] ??= {})[k] = { point: round(d(pairs), 4), lo: bs.length ? round(bs[Math.floor(0.025 * bs.length)], 4) : null, hi: bs.length ? round(bs[Math.ceil(0.975 * bs.length) - 1], 4) : null, tasks: pairs.length };
    }
  }
  return { arms: per, diff };
}

export function markdown(sum) {
  const cols = ['runs', 'success_rate', 'usd_per_run', 'plugin_usd', 'turns', 'total_input_tokens', 'output_tokens', 'screenshots', 'image_tokens_est', 'clicks_ref', 'clicks_coord', 'read_page', 'find', 'wall_s'];
  const lines = [`| arm | ${cols.join(' | ')} |`, `|---|${cols.map(() => '---').join('|')}|`];
  for (const [a, v] of Object.entries(sum.arms)) lines.push(`| ${a} | ${cols.map((c) => v[c] ?? '–').join(' | ')} |`);
  for (const [arm, ks] of Object.entries(sum.diff)) {
    lines.push('', `| ${arm} − off | point | 95% CI | tasks |`, '|---|---|---|---|');
    for (const [k, v] of Object.entries(ks)) lines.push(`| ${k} | ${v.point} | [${v.lo ?? '–'}, ${v.hi ?? '–'}] | ${v.tasks} |`);
  }
  return lines.join('\n');
}

export function markdownByModel(rows, opts) {
  return [...new Set(rows.map((r) => r.model))].flatMap((m) => [`### ${m}`, '', markdown(summarize(rows.filter((r) => r.model === m), opts)), '']).join('\n');
}

export function markdownRuns(rows) {
  const lines = ['| run | success | why | $ | turns | input tokens | screenshots | image tokens (est) | ref / coord clicks | tab closed |', '|---|---|---|---|---|---|---|---|---|---|'];
  for (const r of rows) lines.push(`| ${r.task}.${r.arm}.${r.model}.${r.run} | ${r.success} | ${r.state_why ?? (r.answer_ok ? '–' : 'answer')} | ${round(r.cost_usd ?? 0, 4)} | ${r.num_turns} | ${r.total_input_tokens} | ${r.screenshots} | ${r.image_tokens_est} | ${r.clicks_ref} / ${r.clicks_coord} | ${r.tab_closed} |`);
  return lines.join('\n');
}

async function main() {
  const o = args(process.argv.slice(2), FLAGS);
  if (o.list) {
    for (const t of selectTasks(o.tasks)) process.stdout.write(`${t.id}\t${t.type}\t${t.what}\n`);
    return;
  }
  if (o.estimate) {
    const files = o.rows ? o.rows.split(',') : [path.join(o.out, 'runs.jsonl')];
    const rows = files.flatMap((f) => readJsonl(f.trim()));
    const est = estimateByModel(rows, { tasks: selectTasks(o.tasks), arms: armsOf(o).length, runs: Number(o.runs), models: modelsOf(o), concurrency: 1 });
    process.stdout.write(o.json ? `${JSON.stringify(est)}\n` : `${markdownEstimate(est)}\n`);
    return;
  }
  if (!o.out || !o.work) throw new Error('--out and --work are required');
  const jobs = plan(o);
  if (jobs.some((j) => j.arm !== 'off') && !fs.existsSync(path.join(o.skill, 'SKILL.md'))) throw new Error(`skill arms need ${o.skill}/SKILL.md; run --arms off until it exists`);
  if (o['dry-run']) {
    for (const j of jobs) process.stdout.write(`${j.key}\t${o.claude} ${claudeArgs(promptOf(j.task, 'http://localhost:PORT/'), j.arm, o, j.model, '<wrap>').slice(2).join(' ')}\n`);
    return;
  }
  fs.mkdirSync(o.out, { recursive: true });
  const runsFile = path.join(o.out, 'runs.jsonl');
  const cap = Number(o['max-total-usd']);
  let spent = 0;
  const rows = [];
  // Sequential: one browser, one task tab at a time.
  for (const j of jobs) {
    if (cap > 0 && spent >= cap) break;
    const row = await runOne(j, o, o.out);
    spent += row.cost_usd ?? 0;
    rows.push(row);
    fs.appendFileSync(runsFile, `${JSON.stringify(row)}\n`);
    process.stderr.write(`${j.key} success=${row.success}${row.state_why ? ` (${row.state_why})` : ''} $${round(row.cost_usd ?? 0, 4)} ${Math.round(row.wall_ms / 1000)}s shots=${row.screenshots} tab_closed=${row.tab_closed}${row.error ? ` ${row.error}` : ''}\n`);
  }
  if (rows.length < jobs.length) process.stderr.write(`stopped at the $${cap} Claude cap after ${rows.length} of ${jobs.length} runs\n`);
  const opts = { boot: Number(o.boot), seed: Number(o.seed) };
  fs.writeFileSync(path.join(o.out, 'summary.json'), JSON.stringify(Object.fromEntries([...new Set(rows.map((r) => r.model))].map((m) => [m, summarize(rows.filter((r) => r.model === m), opts)])), null, 2));
  process.stdout.write(`${markdownByModel(rows, opts)}\n${markdownRuns(rows)}\n`);
}

if (isMain(import.meta.url)) main().catch((e) => { process.stderr.write(`${e.stack || e}\n`); process.exit(1); });
