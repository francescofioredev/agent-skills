// Impact metrics shared by the baseline, the window and A/B reader, and the benchmark.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { costOf } from '../lib/prices.mjs';
import { blocks, mcpServer, promptText, resultText } from '../lib/transcript.mjs';
import { percentile, round } from '../lib/util.mjs';

export const TOOLS = ['find_in', 'extract', 'verify_quote', 'compare_screens', 'judge', 'rerank', 'forecast'];
export const CHARS_PER_TOKEN = 4;
// Vision docs: tokens ≈ width × height / 750, long edge resized to 1568 px, so about 1600 tokens at most.
export const IMAGE_MAX_EDGE = 1568;
export const IMAGE_TOKENS_CAP = 1600;
const SPAWN_TOOLS = new Set(['Agent', 'Task']);

export const METRICS = [
  { id: 'usd_per_task', unit: 'USD', formula: 'Σ list-price cost of all tasks (main thread + their subagents) ÷ tasks',
    bias: 'List prices, not the plan actually paid; includes the last task of each session, which has no outcome.' },
  { id: 'cost_per_task', unit: 'USD', formula: 'Σ list-price cost of tasks with a known outcome (main thread + their subagents) ÷ their count',
    bias: 'List prices, not the plan actually paid; cache writes priced at the 5-minute rate unless the transcript splits them.' },
  { id: 'cost_per_success', unit: 'USD', formula: 'Σ cost of tasks with a known outcome ÷ successful tasks',
    bias: 'Inherits every bias of success_rate; the gate metric of the ab → live rule.' },
  { id: 'success_rate', unit: 'share', formula: 'tasks whose next prompt is not a correction (classifier p(correction) ≤ 0.6) ÷ tasks with a next prompt',
    bias: 'The last task of a session has no next prompt and is left out; a task abandoned in silence counts as a success; classifier errors drop the task.' },
  { id: 'turns_per_task', unit: 'API calls', formula: 'deduped main-thread assistant messages per task',
    bias: 'Counts model calls, not user-visible replies; subagent calls are excluded.' },
  { id: 'peak_context', unit: 'tokens', formula: 'max over main-thread calls in a session of input + cache read + cache write tokens',
    bias: 'Grows with session length; a resumed session is a new file and starts a new peak.' },
  { id: 'compactions', unit: 'per session', formula: 'compact_boundary entries (auto and manual) per session; auto shown apart',
    bias: 'Manual /compact reflects habit, not pressure; sessions cut by the window keep only their in-window events.' },
  { id: 'subagents_per_task', unit: 'count', formula: 'subagent transcripts started in the task, linked by the launching tool_use id, else by start time',
    bias: 'Nested subagents count once each; a subagent still running at the window end is cut there.' },
  { id: 'subagent_usd_per_task', unit: 'USD', formula: 'Σ list-price cost of those subagent transcripts ÷ tasks', bias: 'Same as cost_per_task.' },
  { id: 'tool_calls', unit: 'count', formula: 'tool_use blocks per MCP tool in the main thread and subagents', bias: 'None beyond the window cut.' },
  { id: 'tool_kept_out_tokens', unit: 'tokens', formula: 'counterfactual read − tool result, floored at 0; counterfactual = file size ÷ 4 for a path, image tokens for screenshots, 0 for inline text',
    bias: 'File size is read at analysis time, not call time; assumes Claude would have read the whole file; 4 chars per token is an average.' },
  { id: 'tool_usd', unit: 'USD', formula: 'Σ provider calls logged with feature = tool name between the tool_use and its result', bias: 'Two sessions calling the same tool at once share the match.' },
  { id: 'tool_latency_ms', unit: 'ms', formula: 'tool_result timestamp − tool_use timestamp, p50 and p95', bias: 'Includes permission prompts and queueing in the client.' },
];

export function toolName(name) {
  const server = mcpServer(name);
  if (!server || !/system-one/.test(server)) return null;
  const short = name.slice(name.lastIndexOf('__') + 2);
  return TOOLS.includes(short) ? short : null;
}

export function imageSize(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(64 * 1024);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    if (buf.readUInt32BE(0) === 0x89504e47) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      for (let i = 2; i + 9 < n;) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
        i += 2 + buf.readUInt16BE(i + 2);
      }
    }
  } catch {
    return null;
  } finally {
    if (fd != null) fs.closeSync(fd);
  }
  return null;
}

export function imageTokens(file) {
  const s = imageSize(file);
  if (!s || !s.w || !s.h) return fs.existsSync(file) ? IMAGE_TOKENS_CAP : null;
  const k = Math.min(1, IMAGE_MAX_EDGE / Math.max(s.w, s.h));
  return Math.min(IMAGE_TOKENS_CAP, Math.round((s.w * k * s.h * k) / 750));
}

function fileTokens(file) {
  try {
    const st = fs.statSync(file);
    return st.isFile() ? Math.round(st.size / CHARS_PER_TOKEN) : null;
  } catch {
    return null;
  }
}

// What Claude would have read without the tool, in tokens; null when unknown.
export function counterfactualTokens(tool, input = {}, cwd = '.') {
  const at = (p) => path.resolve(cwd, String(p));
  const img = (p) => (/\.(png|jpe?g|webp)$/i.test(p) ? imageTokens(at(p)) : fileTokens(at(p)));
  const sum = (xs) => (xs.some((x) => x == null) ? null : xs.reduce((s, x) => s + x, 0));
  switch (tool) {
    case 'compare_screens': return sum([input.reference, input.built].filter(Boolean).map(img));
    case 'forecast': return input.samples_path ? fileTokens(at(input.samples_path)) : 0;
    case 'rerank': return 0;
    default: {
      const media = [...(input.images || []), ...(input.documents || [])].filter((x) => typeof x === 'string');
      const base = typeof input.text === 'string' && input.text ? 0 : input.path ? fileTokens(at(input.path)) : 0;
      return sum([base, ...media.map(img)]);
    }
  }
}

// Progress and snapshot lines are most of the bytes and carry nothing measured here.
const WANTED = /"type":"(user|assistant|system)"/;

async function* lines(file) {
  const rl = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line || !WANTED.test(line.slice(0, 400)) && !WANTED.test(line)) continue;
    try { yield JSON.parse(line); } catch { /* torn line */ }
  }
}

const ctxTokens = (u) => (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);

function mergeUsage(prev, u) {
  for (const k of ['input_tokens', 'output_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens']) prev[k] = Math.max(prev[k] || 0, u[k] || 0);
  if (u.cache_creation) {
    prev.cache_creation ??= {};
    for (const k of Object.keys(u.cache_creation)) prev.cache_creation[k] = Math.max(prev.cache_creation[k] || 0, u.cache_creation[k] || 0);
  }
}

// One pass over a transcript: deduped messages, prompts, tool uses with their results, compactions.
export async function scanFile(file, { seen = new Set(), from = null, to = null } = {}) {
  const t0 = from ? Date.parse(from) : -Infinity;
  const t1 = to ? Date.parse(to) : Infinity;
  const msgs = new Map();
  const prompts = [];
  const uses = new Map();
  const compactions = [];
  let boundaries = 0;
  let summaries = 0;
  let first = null;
  let last = null;
  let cwd = null;
  for await (const o of lines(file)) {
    const ts = Date.parse(o.timestamp);
    if (!Number.isFinite(ts)) continue;
    if (ts >= t1) continue;
    first ??= ts;
    last = ts;
    cwd ??= o.cwd || null;
    if (o.type === 'system' && o.subtype === 'compact_boundary') {
      boundaries++;
      if (ts >= t0) compactions.push({ ts, trigger: o.compactMetadata?.trigger || 'unknown' });
      continue;
    }
    if (o.type === 'user') {
      if (o.isCompactSummary) { summaries++; if (ts >= t0) compactions.push({ ts, trigger: 'summary' }); continue; }
      for (const b of blocks(o)) {
        if (b.type !== 'tool_result') continue;
        const u = uses.get(b.tool_use_id);
        if (u && u.end == null) { u.end = ts; u.result_chars = resultText(b).length; u.is_error = !!b.is_error; }
      }
      if (!o.isSidechain) {
        const text = promptText(o);
        if (text != null) prompts.push({ id: o.uuid, ts, text, dup: seen.has(`p:${o.uuid}`) });
      }
      continue;
    }
    if (o.type !== 'assistant' || !o.message?.usage || o.message.model === '<synthetic>') continue;
    const id = o.message.id || o.requestId || o.uuid;
    const m = msgs.get(id);
    if (m) mergeUsage(m.usage, o.message.usage);
    else msgs.set(id, { id, ts, model: o.message.model, usage: structuredClone(o.message.usage), side: !!o.isSidechain, dup: seen.has(`m:${id}`) });
    for (const b of blocks(o)) {
      if (b.type !== 'tool_use' || uses.has(b.id)) continue;
      uses.set(b.id, { id: b.id, name: b.name, ts, input: b.input || {}, cwd: o.cwd || cwd, end: null, result_chars: null, is_error: false });
    }
  }
  // A real boundary marks each compaction; older transcripts only carry the summary entry.
  const comp = boundaries ? compactions.filter((c) => c.trigger !== 'summary') : compactions;
  const messages = [...msgs.values()].filter((m) => !m.dup).map((m) => ({ ...m, ...costOf(m.model, m.usage), context: ctxTokens(m.usage) }));
  for (const m of msgs.keys()) seen.add(`m:${m}`);
  for (const p of prompts) seen.add(`p:${p.id}`);
  return { first, last, cwd, messages, prompts, uses: [...uses.values()], compactions: comp };
}

const inSpan = (t, task) => t >= task.start && (task.end == null || t < task.end);

// Tasks of one main session plus its subagent transcripts, cut to [from, to).
export async function scanSession({ file, session, workspace, subagents = [] }, opts = {}) {
  const { seen = new Set(), from = null, to = null } = opts;
  const t0 = from ? Date.parse(from) : -Infinity;
  const s = await scanFile(file, { seen, from, to });
  const real = s.prompts;
  const tasks = [];
  for (let n = 0; n < real.length; n++) {
    const p = real[n];
    const next = real[n + 1];
    if (p.dup || p.ts < t0) continue;
    tasks.push({
      id: p.id, session, workspace, n,
      start: p.ts, end: next ? next.ts : null,
      next_id: next ? next.id : null, next_prompt: next ? next.text : null,
      turns: 0, usd_main: 0, usd_sub: 0, price_unknown: false, subagents: 0, tool_uses: 0, mcp_calls: 0,
    });
  }
  const taskAt = (t) => tasks.find((k) => inSpan(t, k)) || null;
  const main = s.messages.filter((m) => !m.side);
  for (const m of main) {
    const k = taskAt(m.ts);
    if (!k) continue;
    k.turns++;
    k.usd_main += m.usd;
    if (m.price_unknown) k.price_unknown = true;
  }
  const useTask = new Map();
  const calls = [];
  const addUses = (uses, from) => {
    for (const u of uses) {
      const k = (from && useTask.get(from)) || taskAt(u.ts);
      if (!k) continue;
      useTask.set(u.id, k);
      k.tool_uses++;
      if (!u.name?.startsWith('mcp__')) continue;
      k.mcp_calls++;
      calls.push(callRow(u, k));
    }
  };
  addUses(s.uses);
  const subs = [];
  for (const sub of subagents) {
    const r = await scanFile(sub.file, { seen, from: null, to });
    if (r.first == null) continue;
    subs.push({ ...sub, r, meta: readMeta(sub.file) });
  }
  subs.sort((a, b) => a.r.first - b.r.first);
  for (const sub of subs) {
    const k = (sub.meta?.toolUseId && useTask.get(sub.meta.toolUseId)) || taskAt(sub.r.first);
    if (!k) continue;
    k.subagents++;
    for (const m of sub.r.messages) {
      k.usd_sub += m.usd;
      if (m.price_unknown) k.price_unknown = true;
    }
    for (const u of sub.r.uses) useTask.set(u.id, k);
    for (const u of sub.r.uses) {
      k.tool_uses++;
      if (!u.name?.startsWith('mcp__')) continue;
      k.mcp_calls++;
      calls.push(callRow(u, k));
    }
  }
  for (const k of tasks) k.usd = k.usd_main + k.usd_sub;
  const inWin = main.filter((m) => m.ts >= t0);
  const sessionRow = {
    session, workspace,
    first: s.first, last: s.last,
    tasks: tasks.length,
    peak_context: inWin.length ? Math.max(...inWin.map((m) => m.context)) : null,
    compactions: s.compactions.length,
    compactions_auto: s.compactions.filter((c) => c.trigger === 'auto').length,
  };
  return { session: sessionRow, tasks, calls };
}

function readMeta(file) {
  try {
    return JSON.parse(fs.readFileSync(file.replace(/\.jsonl$/, '.meta.json'), 'utf8'));
  } catch {
    return null;
  }
}

function callRow(u, k) {
  const short = toolName(u.name);
  const result_tokens = u.result_chars == null ? null : Math.round(u.result_chars / CHARS_PER_TOKEN);
  const cf = short ? counterfactualTokens(short, u.input, u.cwd || '.') : null;
  return {
    session: k.session, workspace: k.workspace, task: k.id,
    tool: u.name, server: mcpServer(u.name), short,
    ts: u.ts, ms: u.end == null ? null : u.end - u.ts,
    result_tokens, is_error: u.is_error,
    counterfactual_tokens: cf,
    kept_out_tokens: cf == null || result_tokens == null ? null : Math.max(0, cf - result_tokens),
    usd: null, provider_calls: 0,
  };
}

// Plugin spend: provider calls logged under the tool's feature while the tool call was open.
export function attachSpend(calls, providerRows) {
  const byFeature = new Map();
  for (const r of providerRows) {
    const t = Date.parse(r.ts);
    if (!Number.isFinite(t)) continue;
    (byFeature.get(r.feature) || byFeature.set(r.feature, []).get(r.feature)).push({ t, usd: Number(r.usd) || 0 });
  }
  for (const c of calls) {
    if (!c.short) continue;
    const rows = byFeature.get(c.short) || [];
    const end = c.ms == null ? c.ts + 60000 : c.ts + c.ms + 2000;
    const hit = rows.filter((r) => r.t >= c.ts - 1000 && r.t <= end);
    c.provider_calls = hit.length;
    c.usd = hit.reduce((s, r) => s + r.usd, 0);
  }
  return calls;
}

// Seeded PRNG so reruns of the bootstrap give the same intervals.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Per-session sufficient statistics; every task-level metric is a ratio of their sums.
export function sessionStats(sessionRow, tasks) {
  const known = tasks.filter((t) => t.success != null);
  return {
    tasks: tasks.length,
    known: known.length,
    successes: known.filter((t) => t.success).length,
    usd_known: known.reduce((s, t) => s + t.usd, 0),
    usd: tasks.reduce((s, t) => s + t.usd, 0),
    turns: tasks.reduce((s, t) => s + t.turns, 0),
    subagents: tasks.reduce((s, t) => s + t.subagents, 0),
    usd_sub: tasks.reduce((s, t) => s + t.usd_sub, 0),
    peak: sessionRow.peak_context,
    compactions: sessionRow.compactions,
    compactions_auto: sessionRow.compactions_auto,
  };
}

const div = (a, b) => (b ? a / b : null);

export function pointEstimates(stats) {
  const S = (k) => stats.reduce((s, x) => s + (x[k] || 0), 0);
  const peaks = stats.map((x) => x.peak).filter((x) => x != null);
  return {
    sessions: stats.length,
    tasks: S('tasks'),
    known: S('known'),
    successes: S('successes'),
    usd_per_task: div(S('usd'), S('tasks')),
    cost_per_task: div(S('usd_known'), S('known')),
    cost_per_success: div(S('usd_known'), S('successes')),
    success_rate: div(S('successes'), S('known')),
    turns_per_task: div(S('turns'), S('tasks')),
    subagents_per_task: div(S('subagents'), S('tasks')),
    subagent_usd_per_task: div(S('usd_sub'), S('tasks')),
    peak_context: peaks.length ? peaks.reduce((s, x) => s + x, 0) / peaks.length : null,
    compactions: div(S('compactions'), stats.length),
    compactions_auto: div(S('compactions_auto'), stats.length),
  };
}

export const CI_KEYS = ['usd_per_task', 'cost_per_task', 'cost_per_success', 'success_rate', 'turns_per_task', 'subagents_per_task', 'subagent_usd_per_task', 'peak_context', 'compactions', 'compactions_auto'];

// Cluster bootstrap over sessions: tasks of one session move together, 95% percentile interval.
export function bootstrap(stats, { B = 2000, seed = 1 } = {}) {
  const rnd = mulberry32(seed);
  const draws = Object.fromEntries(CI_KEYS.map((k) => [k, []]));
  if (!stats.length) return Object.fromEntries(CI_KEYS.map((k) => [k, [null, null]]));
  for (let b = 0; b < B; b++) {
    const sample = Array.from({ length: stats.length }, () => stats[Math.floor(rnd() * stats.length)]);
    const e = pointEstimates(sample);
    for (const k of CI_KEYS) if (e[k] != null) draws[k].push(e[k]);
  }
  return Object.fromEntries(CI_KEYS.map((k) => [k, draws[k].length ? [percentile(draws[k], 2.5), percentile(draws[k], 97.5)] : [null, null]]));
}

export function summarize(stats, opts = {}) {
  const e = pointEstimates(stats);
  const ci = bootstrap(stats, opts);
  const out = { sessions: e.sessions, tasks: e.tasks, known: e.known, successes: e.successes };
  for (const k of CI_KEYS) out[k] = { value: e[k], lo: ci[k][0], hi: ci[k][1] };
  const peaks = stats.map((x) => x.peak).filter((x) => x != null);
  out.peak_context.p50 = peaks.length ? percentile(peaks, 50) : null;
  out.peak_context.p90 = peaks.length ? percentile(peaks, 90) : null;
  return out;
}

export function toolSummary(calls) {
  const out = {};
  for (const c of calls) {
    const k = c.short || c.server || c.tool;
    const t = (out[k] ??= { calls: 0, errors: 0, ms: [], result_tokens: 0, counterfactual_tokens: 0, kept_out_tokens: 0, unknown_counterfactual: 0, usd: 0, provider_calls: 0, system_one: !!c.short });
    t.calls++;
    if (c.is_error) t.errors++;
    if (c.ms != null) t.ms.push(c.ms);
    t.result_tokens += c.result_tokens || 0;
    if (c.short) {
      if (c.counterfactual_tokens == null) t.unknown_counterfactual++;
      else { t.counterfactual_tokens += c.counterfactual_tokens; t.kept_out_tokens += c.kept_out_tokens || 0; }
      t.usd += c.usd || 0;
      t.provider_calls += c.provider_calls || 0;
    }
  }
  for (const t of Object.values(out)) {
    t.ms_p50 = t.ms.length ? percentile(t.ms, 50) : null;
    t.ms_p95 = t.ms.length ? percentile(t.ms, 95) : null;
    t.usd = round(t.usd, 6);
    delete t.ms;
  }
  return out;
}

export { round };
