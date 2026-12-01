#!/usr/bin/env node
// Benchmark runner: each task in a fresh dir, `claude -p` with the plugin on and off, graded offline.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { args, callsBetween, isMain, readJsonl, round } from '../../lib/util.mjs';
import { mulberry32 } from '../metrics.mjs';
import { RENDERED } from './fixtures.mjs';
import { grade } from './graders.mjs';
import { TASKS, taskById } from './tasks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const FIXTURES = path.join(HERE, 'fixtures');
export const PLUGIN = path.resolve(HERE, '../../..');
const MCP_PREFIX = 'mcp__plugin_system-one_system-one__';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export const FLAGS = {
  list: false, render: false, estimate: false, 'dry-run': false, json: false,
  tasks: '', arms: 'on,off', runs: '1', out: '', work: '', model: 'sonnet', 'max-budget-usd': '1',
  modes: '', tools: 'Read,Grep,Glob', concurrency: '2', timeout: '600', claude: 'claude', chrome: process.env.CHROME || CHROME,
  plugin: PLUGIN, seed: '1', boot: '2000', bare: false,
};

export function selectTasks(spec) {
  if (!spec) return TASKS;
  return spec.split(',').map((id) => taskById(id.trim()) ?? (() => { throw new Error(`unknown task ${id}`); })());
}

export function prepare(task, dir, fixtures = FIXTURES) {
  fs.mkdirSync(dir, { recursive: true });
  for (const [rel, body] of Object.entries(task.files())) {
    const dest = path.join(dir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (body?.copy) fs.copyFileSync(path.join(fixtures, body.copy), dest);
    else fs.writeFileSync(dest, body);
  }
  return dir;
}

// `--modes router=live,trim=shadow` becomes SYSTEM_ONE_ROUTER=live, SYSTEM_ONE_TRIM=shadow on the on arm.
export function modeEnv(modes) {
  const env = {};
  for (const kv of String(modes || '').split(',').filter(Boolean)) {
    const [k, v] = kv.split('=');
    env[`SYSTEM_ONE_${k.trim().toUpperCase()}`] = v.trim();
  }
  return env;
}

// A run started from inside a Claude Code session must not inherit that session's IDE, messaging or child wiring.
const SESSION_ENV = /^(CLAUDECODE|CLAUDE_PID|CLAUDE_EFFORT|CLAUDE_CODE_.*|CLAUDE_AGENT_SDK_.*|VSCODE_.*|MCP_CONNECTION_NONBLOCKING|ENABLE_IDE_INTEGRATION|TERM_PROGRAM.*)$/;

export function childEnv(base, extra = {}) {
  const env = {};
  for (const [k, v] of Object.entries(base)) if (!SESSION_ENV.test(k)) env[k] = v;
  // claude.ai connectors survive --restricted and add their full tool schemas (~450k tokens) to the second call.
  return { ...env, ENABLE_CLAUDEAI_MCP_SERVERS: 'false', ...extra };
}

export function claudeArgs(task, arm, o) {
  const a = ['-p', task.prompt, '--output-format', 'stream-json', '--verbose', '--no-session-persistence',
    // --restricted drops user settings but keeps --plugin-dir MCP; --strict-mcp-config would drop it too.
    '--restricted', '--permission-mode', 'dontAsk', '--model', o.model, '--max-budget-usd', String(o['max-budget-usd']),
    '--tools', o.tools, '--allowedTools', o.tools];
  // --bare skips hooks, plugin sync, auto-memory and CLAUDE.md discovery; it needs ANTHROPIC_API_KEY.
  if (o.bare) a.push('--bare');
  if (arm === 'on') a.push('--plugin-dir', o.plugin, '--allowedTools', MCP_PREFIX.replace(/__$/, ''));
  return a;
}

export function plan(o) {
  const tasks = selectTasks(o.tasks);
  const arms = o.arms.split(',').map((s) => s.trim()).filter(Boolean);
  const runs = Number(o.runs);
  const jobs = [];
  for (let r = 1; r <= runs; r++) for (const t of tasks) for (const arm of arms) jobs.push({ task: t, arm, run: r, key: `${t.id}.${arm}.${r}` });
  return jobs;
}

// Reads a stream-json transcript: init facts, tool use, plugin spend from tool results, and the final result.
export function parseStream(lines) {
  const out = { plugins: [], mcp: [], tools: {}, plugin_usd: 0, plugin_calls: 0, result: null, text: '' };
  const names = new Map();
  for (const line of lines) {
    let m;
    try { m = JSON.parse(line); } catch { continue; }
    if (m.type === 'system' && m.subtype === 'init') {
      out.plugins = (m.plugins ?? []).map((p) => p.name ?? p);
      out.mcp = (m.mcp_servers ?? []).map((s) => `${s.name}:${s.status}`);
    }
    for (const c of m.message?.content ?? []) {
      if (c.type === 'tool_use') { names.set(c.id, c.name); out.tools[c.name] = (out.tools[c.name] ?? 0) + 1; }
      if (c.type === 'tool_result' && names.get(c.tool_use_id)?.startsWith(MCP_PREFIX)) {
        out.plugin_calls++;
        const text = Array.isArray(c.content) ? c.content.map((x) => x.text ?? '').join('') : String(c.content ?? '');
        try { out.plugin_usd += Number(JSON.parse(text).usd) || 0; } catch { /* error text */ }
      }
    }
    if (m.type === 'result') { out.result = m; out.text = m.result ?? ''; }
  }
  out.plugin_usd = round(out.plugin_usd, 6);
  return out;
}

export function rowOf(job, parsed, { wall_ms, logged_usd = null, exit = 0 }) {
  const r = parsed.result ?? {};
  const u = r.usage ?? {};
  const g = grade(job.task.grade, parsed.text);
  return {
    task: job.task.id, type: job.task.type, arm: job.arm, run: job.run,
    success: g.success, answer_line: g.answer_line, missing: g.missing, forbidden: g.forbidden,
    cost_usd: r.total_cost_usd ?? null, num_turns: r.num_turns ?? null, duration_ms: r.duration_ms ?? null, wall_ms,
    input_tokens: u.input_tokens ?? null, output_tokens: u.output_tokens ?? null,
    cache_read_tokens: u.cache_read_input_tokens ?? null, cache_creation_tokens: u.cache_creation_input_tokens ?? null,
    plugin_usd: logged_usd ?? parsed.plugin_usd, plugin_calls: parsed.plugin_calls,
    tools: parsed.tools, plugin_loaded: parsed.plugins.some((p) => /system-one/.test(p)), mcp: parsed.mcp,
    error: r.is_error ? (r.subtype ?? 'error') : exit ? `exit ${exit}` : null,
  };
}

function runOne(job, o, outDir) {
  const dir = path.join(o.work, job.key);
  fs.rmSync(dir, { recursive: true, force: true });
  prepare(job.task, path.join(dir, 'task'));
  const data = path.join(dir, 'data');
  fs.mkdirSync(data, { recursive: true });
  const env = childEnv(process.env, { CLAUDE_PLUGIN_DATA: '', SYSTEM_ONE_DATA: data, ...(job.arm === 'on' ? modeEnv(o.modes) : {}) });
  const raw = path.join(outDir, 'raw', `${job.key}.jsonl`);
  fs.mkdirSync(path.dirname(raw), { recursive: true });
  const start = new Date();
  return new Promise((resolve) => {
    const child = spawn(o.claude, claudeArgs(job.task, job.arm, o), { cwd: path.join(dir, 'task'), env, stdio: ['ignore', 'pipe', 'pipe'] });
    const sink = fs.createWriteStream(raw);
    child.stdout.pipe(sink);
    let err = '';
    child.stderr.on('data', (d) => { err += d; });
    const timer = setTimeout(() => child.kill('SIGTERM'), Number(o.timeout) * 1000);
    child.on('close', (code) => {
      clearTimeout(timer);
      sink.end(() => {
        const end = new Date();
        const parsed = parseStream(fs.readFileSync(raw, 'utf8').split('\n'));
        const logged = callsBetween(data, start, end).reduce((s, c) => s + (Number(c.usd) || 0), 0);
        const row = rowOf(job, parsed, { wall_ms: end - start, logged_usd: job.arm === 'on' ? round(Math.max(logged, parsed.plugin_usd), 6) : 0, exit: code });
        if (err.trim()) fs.writeFileSync(path.join(outDir, 'raw', `${job.key}.stderr`), err);
        resolve(row);
      });
    });
  });
}

async function pool(items, n, fn) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: Math.max(1, n) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

const mean = (xs) => { const v = xs.filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };

// Per-arm means and the paired on−off difference with a percentile bootstrap over tasks.
export function summarize(rows, { boot = 2000, seed = 1 } = {}) {
  const arms = [...new Set(rows.map((r) => r.arm))];
  const per = {};
  for (const a of arms) {
    const rs = rows.filter((r) => r.arm === a);
    const ok = rs.filter((r) => r.success);
    const cost = rs.map((r) => (r.cost_usd ?? 0) + (r.plugin_usd ?? 0));
    per[a] = {
      runs: rs.length, success_rate: round(ok.length / rs.length, 3),
      claude_usd: round(mean(rs.map((r) => r.cost_usd)), 4), plugin_usd: round(mean(rs.map((r) => r.plugin_usd)), 5),
      usd_per_run: round(mean(cost), 4), usd_per_success: ok.length ? round(cost.reduce((a, b) => a + b, 0) / ok.length, 4) : null,
      turns: round(mean(rs.map((r) => r.num_turns)), 1), wall_s: round(mean(rs.map((r) => r.wall_ms)) / 1000, 1),
      output_tokens: round(mean(rs.map((r) => r.output_tokens)), 0), plugin_calls: round(mean(rs.map((r) => r.plugin_calls)), 2),
    };
  }
  const diff = {};
  if (per.on && per.off) {
    const tasks = [...new Set(rows.map((r) => r.task))];
    const byTask = (t, a) => rows.filter((r) => r.task === t && r.arm === a);
    const pairs = tasks.map((t) => ({ on: byTask(t, 'on'), off: byTask(t, 'off') })).filter((p) => p.on.length && p.off.length);
    const stat = {
      usd_per_run: (r) => (r.cost_usd ?? 0) + (r.plugin_usd ?? 0),
      success_rate: (r) => (r.success ? 1 : 0),
      wall_s: (r) => r.wall_ms / 1000,
    };
    const rnd = mulberry32(seed);
    for (const [k, f] of Object.entries(stat)) {
      const d = (ps) => mean(ps.map((p) => mean(p.on.map(f)) - mean(p.off.map(f))));
      const point = d(pairs);
      const bs = [];
      for (let b = 0; b < boot && pairs.length > 1; b++) bs.push(d(pairs.map(() => pairs[Math.floor(rnd() * pairs.length)])));
      bs.sort((a, b) => a - b);
      diff[k] = { point: round(point, 4), lo: bs.length ? round(bs[Math.floor(0.025 * bs.length)], 4) : null, hi: bs.length ? round(bs[Math.ceil(0.975 * bs.length) - 1], 4) : null, tasks: pairs.length };
    }
  }
  return { arms: per, diff };
}

// Full-run cost and time from observed per-run means.
export function estimate(rows, { tasks = TASKS.length, arms = 2, runs = 3, concurrency = 2 } = {}) {
  const s = summarize(rows, { boot: 0 }).arms;
  const per = Object.values(s);
  const usd = mean(per.map((a) => a.usd_per_run));
  const wall = mean(per.map((a) => a.wall_s));
  const n = tasks * arms * runs;
  return { runs: n, usd: round(usd * n, 2), hours: round((wall * n) / concurrency / 3600, 2), usd_per_run: round(usd, 4), wall_s_per_run: round(wall, 1) };
}

export function markdown(sum, est) {
  const cols = ['runs', 'success_rate', 'usd_per_run', 'usd_per_success', 'claude_usd', 'plugin_usd', 'plugin_calls', 'turns', 'output_tokens', 'wall_s'];
  const lines = [`| arm | ${cols.join(' | ')} |`, `|---|${cols.map(() => '---').join('|')}|`];
  for (const [a, v] of Object.entries(sum.arms)) lines.push(`| ${a} | ${cols.map((c) => v[c] ?? '–').join(' | ')} |`);
  if (Object.keys(sum.diff).length) {
    lines.push('', '| on − off | point | 95% CI | tasks |', '|---|---|---|---|');
    for (const [k, v] of Object.entries(sum.diff)) lines.push(`| ${k} | ${v.point} | [${v.lo ?? '–'}, ${v.hi ?? '–'}] | ${v.tasks} |`);
  }
  if (est) lines.push('', `Full run estimate: ${est.runs} runs, about $${est.usd} and ${est.hours} h at the observed $${est.usd_per_run} and ${est.wall_s_per_run} s per run.`);
  return lines.join('\n');
}

export function render(o) {
  fs.mkdirSync(FIXTURES, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(o.work || FIXTURES, '.render-'));
  try {
    for (const [name, spec] of Object.entries(RENDERED)) {
      const html = path.join(tmp, `${name}.html`);
      fs.writeFileSync(html, spec.html());
      const dest = path.join(FIXTURES, name);
      const a = ['--headless', '--disable-gpu', '--hide-scrollbars', '--no-first-run', `--user-data-dir=${path.join(tmp, 'profile')}`];
      if (spec.pdf) a.push('--no-pdf-header-footer', `--print-to-pdf=${dest}`);
      else a.push(`--window-size=${spec.size ?? '1280,800'}`, `--screenshot=${dest}`);
      const r = spawnSync(o.chrome, [...a, `file://${html}`], { stdio: 'ignore' });
      if (r.status !== 0 || !fs.existsSync(dest)) throw new Error(`render failed: ${name}`);
      process.stderr.write(`${name} ${fs.statSync(dest).size} bytes\n`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function main() {
  const o = args(process.argv.slice(2), FLAGS);
  if (o.list) {
    for (const t of selectTasks(o.tasks)) process.stdout.write(`${t.id}\t${t.type}\t${t.what}\n`);
    return;
  }
  if (o.render) return render(o);
  if (o.estimate) {
    const rows = readJsonl(path.join(o.out, 'runs.jsonl'));
    const est = estimate(rows, { runs: Number(o.runs), concurrency: Number(o.concurrency) });
    process.stdout.write(o.json ? `${JSON.stringify(est)}\n` : `${markdown(summarize(rows, { boot: Number(o.boot), seed: Number(o.seed) }), est)}\n`);
    return;
  }
  if (!o.out || !o.work) throw new Error('--out and --work are required');
  const jobs = plan(o);
  if (o['dry-run']) {
    for (const j of jobs) {
      prepare(j.task, path.join(o.work, j.key, 'task'));
      process.stdout.write(`${j.key}\t${o.claude} ${claudeArgs(j.task, j.arm, o).slice(2).join(' ')}\n`);
    }
    return;
  }
  fs.mkdirSync(o.out, { recursive: true });
  const runsFile = path.join(o.out, 'runs.jsonl');
  const rows = await pool(jobs, Number(o.concurrency), async (j) => {
    const row = await runOne(j, o, o.out);
    fs.appendFileSync(runsFile, `${JSON.stringify(row)}\n`);
    process.stderr.write(`${j.key} success=${row.success} $${row.cost_usd} plugin $${row.plugin_usd} ${Math.round(row.wall_ms / 1000)}s${row.error ? ` ${row.error}` : ''}\n`);
    return row;
  });
  const sum = summarize(rows, { boot: Number(o.boot), seed: Number(o.seed) });
  fs.writeFileSync(path.join(o.out, 'summary.json'), JSON.stringify(sum, null, 2));
  process.stdout.write(`${markdown(sum)}\n`);
}

if (isMain(import.meta.url)) main().catch((e) => { process.stderr.write(`${e.stack || e}\n`); process.exit(1); });
