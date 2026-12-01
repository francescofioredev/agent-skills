#!/usr/bin/env node
// Cost per successful task from transcripts, grouped by each feature's hook arm (shadow log), with the ab → live gate.
import fs from 'node:fs';
import path from 'node:path';
import { EVAL_DIR } from './mine.mjs';
import { costOf } from './lib/prices.mjs';
import { listTranscripts, promptText, readEntries } from './lib/transcript.mjs';
import { loadLogs } from './shadow-report.mjs';
import { callsBetween, dataDir, isMain, loadImpl, round, share, writeRun } from './lib/util.mjs';

export const CORRECTION_THRESHOLD = 0.6;
export const MIN_TASKS_PER_ARM = 100;
const MAX_CHARS = 2000;

// Wave 03 classifier, reworded from orchestrator → worker to user → Claude.
export const QUESTIONS = {
  correction: {
    type: 'noul',
    instructions: 'Does `message`, sent by a user to Claude, tell Claude that work it already delivered is wrong, rejected, incomplete, or must be fixed or redone?',
    criteria: {
      true: 'It reports a defect, a failed check or review finding, a rejected or disliked result, a missed requirement, or asks to redo or fix delivered work.',
      false: "It is a go-ahead, new information, a new task, an answer to Claude's question, a relay of a decision, a pause, a status request, or a restart after a stall.",
    },
  },
  user_rejected: {
    type: 'noul',
    instructions: 'Does `message` say that the user rejected, disliked or asked to change work Claude delivered?',
    criteria: { true: "It states the user's negative feedback or a request to change the delivered result.", false: 'It carries no dissatisfaction with delivered work.' },
  },
  quality: {
    type: 'noul',
    instructions: "Is the problem raised in `message` about the quality or judgement of Claude's result, as opposed to a mechanical slip or an external cause?",
    criteria: {
      true: 'The result missed the intent, looks poor, is badly designed, misunderstood the task or made a wrong decision.',
      false: 'There is no problem, or it is a typo, a conflict, a red CI caused by something else, a tooling failure or a changed requirement.',
    },
  },
};

// Keys and tokens never leave the machine, even inside a prompt.
export function redact(text) {
  return String(text)
    .replace(/\b(sk|pk|rk|ghp|gho|ghs|xox[abp])[-_][A-Za-z0-9_-]{12,}/g, '[secret]')
    .replace(/\b(?:Bearer|token|api[_-]?key|password|secret)\b\s*[:=]?\s*\S{8,}/gi, '[secret]')
    .replace(/\b[A-Za-z0-9+/_-]{40,}\b/g, '[secret]')
    .slice(0, MAX_CHARS);
}

// Default classifier: core's Jev provider when it is on main, else the eval fallback client.
export async function defaultClassifier() {
  const core = new URL('../lib/providers/jev.mjs', import.meta.url);
  const jev = fs.existsSync(core) ? await import(core.href) : await import('./lib/jev.mjs');
  return {
    async classify(text) {
      const r = await jev.ask({ state: { message: redact(text) }, questions: QUESTIONS, feature: 'eval-cost-per-task', timeoutMs: 15000 });
      if (!r.ok) throw new Error(r.error);
      const a = r.answers || r.result || {};
      const p = (k) => Number(a[k]?.noul ?? a[k]);
      return { correction: p('correction'), user_rejected: p('user_rejected'), quality: p('quality') };
    },
  };
}

// Deduped assistant messages: entries repeat per content block with one message.id, so keep the max of each usage field.
export function assistantMessages(entries) {
  const byId = new Map();
  for (const o of entries) {
    if (o.type !== 'assistant' || !o.message?.usage || o.message.model === '<synthetic>') continue;
    const id = o.message.id || o.requestId || o.uuid;
    const u = o.message.usage;
    const prev = byId.get(id);
    if (!prev) { byId.set(id, { id, ts: o.timestamp, model: o.message.model, usage: structuredClone(u) }); continue; }
    for (const k of ['input_tokens', 'output_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens']) prev.usage[k] = Math.max(prev.usage[k] || 0, u[k] || 0);
    if (u.cache_creation) {
      prev.usage.cache_creation ??= {};
      for (const k of Object.keys(u.cache_creation)) prev.usage.cache_creation[k] = Math.max(prev.usage.cache_creation[k] || 0, u.cache_creation[k] || 0);
    }
  }
  return [...byId.values()].map((m) => ({ ...m, ...costOf(m.model, m.usage) }));
}

// A task is one real prompt and everything until the next one; the next prompt says whether it succeeded.
export function splitTasks(entries, sessionId) {
  const prompts = [];
  entries.forEach((o, i) => { if (!o.isSidechain && promptText(o) != null) prompts.push(i); });
  const tasks = [];
  for (let n = 0; n < prompts.length; n++) {
    const from = prompts[n];
    const to = n + 1 < prompts.length ? prompts[n + 1] : entries.length;
    const msgs = assistantMessages(entries.slice(from, to));
    tasks.push({
      session_id: sessionId,
      n,
      start: entries[from].timestamp,
      end: n + 1 < prompts.length ? entries[to].timestamp : null,
      next_prompt: n + 1 < prompts.length ? promptText(entries[to]) : null,
      messages: msgs.length,
      usd: msgs.reduce((s, m) => s + m.usd, 0),
      price_unknown: msgs.some((m) => m.price_unknown),
    });
  }
  return tasks;
}

// Subagent spend lands on the task whose span holds the subagent message.
export function addSubagentCost(tasks, subMessages) {
  for (const m of subMessages) {
    const t = Date.parse(m.ts);
    const task = tasks.find((k) => Date.parse(k.start) <= t && (k.end == null || t < Date.parse(k.end)));
    if (!task) continue;
    task.usd += m.usd;
    task.subagent_messages = (task.subagent_messages || 0) + 1;
    if (m.price_unknown) task.price_unknown = true;
  }
  return tasks;
}

// The arm a session ran in for one feature: ab-live / ab-shadow under ab, else the mode, else none.
export function armsBySession(shadowRows) {
  const out = {};
  for (const r of shadowRows) {
    if (!r.session_id || !r.feature) continue;
    const arm = r.mode === 'ab' ? (r.live ? 'live' : 'shadow') : r.mode;
    ((out[r.feature] ??= {})[r.session_id] ??= arm);
  }
  return out;
}

function summarize(tasks) {
  const known = tasks.filter((t) => t.success != null);
  const ok = known.filter((t) => t.success);
  const usd = known.reduce((s, t) => s + t.usd, 0);
  return {
    tasks: tasks.length,
    known: known.length,
    successes: ok.length,
    success_rate: share(ok.length, known.length),
    usd: round(usd, 4),
    usd_per_task: known.length ? round(usd / known.length, 4) : null,
    usd_per_success: ok.length ? round(usd / ok.length, 4) : null,
  };
}

export function report(tasks, arms, { minTasks = MIN_TASKS_PER_ARM } = {}) {
  const features = {};
  for (const [feature, bySession] of Object.entries(arms)) {
    const groups = {};
    for (const t of tasks) (groups[bySession[t.session_id] || 'none'] ??= []).push(t);
    const row = Object.fromEntries(Object.entries(groups).map(([arm, ts]) => [arm, summarize(ts)]));
    const live = row.live;
    const shadow = row.shadow;
    const enough = !!live && !!shadow && live.known >= minTasks && shadow.known >= minTasks;
    row.gate = {
      enough_tasks: enough,
      cheaper: enough && live.usd_per_success != null && shadow.usd_per_success != null ? live.usd_per_success < shadow.usd_per_success : null,
      success_not_worse: enough ? live.success_rate >= shadow.success_rate : null,
    };
    row.gate.ab_to_live = enough && row.gate.cheaper === true && row.gate.success_not_worse === true;
    features[feature] = row;
  }
  return { all: summarize(tasks), price_unknown_tasks: tasks.filter((t) => t.price_unknown).length, features };
}

export async function collectTasks(files, { since = null } = {}) {
  const t0 = since ? Date.parse(since) : 0;
  const bySession = new Map();
  const subs = [];
  for (const f of files) {
    const entries = [];
    for await (const o of readEntries(f.file)) entries.push(o);
    if (f.kind === 'subagent') { subs.push({ session: f.session.split('/')[0], msgs: assistantMessages(entries) }); continue; }
    const tasks = splitTasks(entries, f.session).filter((t) => Date.parse(t.start) >= t0);
    for (const t of tasks) t.workspace = f.workspace;
    bySession.set(f.session, tasks);
  }
  for (const s of subs) if (bySession.has(s.session)) addSubagentCost(bySession.get(s.session), s.msgs);
  return [...bySession.values()].flat().sort((a, b) => (a.start < b.start ? -1 : 1));
}

export async function classifyTasks(tasks, classifier) {
  for (const t of tasks) {
    if (t.next_prompt == null) { t.success = null; continue; }
    try {
      t.scores = await classifier.classify(t.next_prompt);
      t.success = !(t.scores.correction > CORRECTION_THRESHOLD);
    } catch (e) {
      t.success = null;
      t.error = String(e?.message || e).slice(0, 200);
    }
  }
  return tasks;
}

async function main(argv) {
  const a = { workspace: [], since: null, limit: 0, classifier: null, data: dataDir(), 'min-tasks': MIN_TASKS_PER_ARM };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i].replace(/^--/, '');
    if (!(k in a)) throw new Error(`unknown flag --${k}`);
    if (k === 'workspace') a.workspace.push(argv[++i]); else a[k] = argv[++i];
  }
  if (!a.workspace.length) {
    console.error('usage: cost-per-task.mjs --workspace <cwd> [...] [--since <iso>] [--limit N] [--classifier <module>] [--data <dir>] [--min-tasks N]');
    process.exit(2);
  }
  const classifier = a.classifier ? await loadImpl(a.classifier) : await defaultClassifier();
  const start = new Date();
  let tasks = await collectTasks(listTranscripts(a.workspace), { since: a.since });
  // With --limit, classify only the most recent N tasks that have a next prompt and report on those.
  if (Number(a.limit)) tasks = tasks.filter((t) => t.next_prompt != null).slice(-Number(a.limit));
  await classifyTasks(tasks, classifier);
  const { shadow } = loadLogs(a.data, a.since);
  const out = report(tasks, armsBySession(shadow), { minTasks: Number(a['min-tasks']) });
  const calls = callsBetween(dataDir(), start, new Date());
  out.classifier = { calls: calls.length, usd: round(calls.reduce((s, c) => s + (Number(c.usd) || 0), 0), 6), errors: tasks.filter((t) => t.error).length };
  const rows = tasks.map(({ next_prompt, ...t }) => t);
  out.run_file = writeRun(EVAL_DIR, 'cost-per-task', out, rows);
  console.log(JSON.stringify(out, null, 2));
}

if (isMain(import.meta.url)) await main(process.argv.slice(2));
