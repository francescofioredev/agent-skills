import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { dataDir } from '../lib/config.mjs';
import { lastAssistantText, lastUserPrompt, readTail, turnToolCalls } from '../lib/guards/transcript.mjs';
import { runHook } from '../lib/hook.mjs';
import { ask } from '../lib/providers/jev.mjs';
import { STOP } from '../lib/questions/guards.mjs';
import { secretSource } from '../lib/redact.mjs';

const OUTCOME = /\b(pass(?:es|ed)?|fail(?:s|ed)?|fixed|added|removed|created|updated|wrote|renamed|deleted|works?|green|red|merged|pushed|ran|runs|returns?|exits?|errors?|succeed(?:s|ed)?|verified|confirmed|now)\b/i;
const round = (x) => (x == null ? null : Math.round(x * 1000) / 1000);

// Sentences of the response that report an outcome, most checkable first, in their original order.
export function claims(text) {
  const plain = String(text || '').replace(/```[\s\S]*?```/g, '\n');
  const parts = plain
    .split(/\n+|(?<=[.!;])\s+/)
    .map((s) => s.replace(/^[\s>*#|-]+|^\d+[.)]\s*/g, '').trim())
    .filter((s) => s.length >= 15 && s.length <= 300 && !s.endsWith('?'));
  return parts
    .map((s, i) => ({ s, i, k: (OUTCOME.test(s) ? 2 : 0) + (/\d/.test(s) ? 1 : 0) }))
    .filter((x) => x.k > 0)
    .sort((a, b) => b.k - a.k || a.i - b.i)
    .slice(0, STOP.MAX_CLAIMS)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.s);
}

function summary(input) {
  if (!input || typeof input !== 'object') return '';
  return String(input.command ?? input.file_path ?? input.pattern ?? input.url ?? JSON.stringify(input)).slice(0, 300);
}

export function paragraphs(calls) {
  const out = [];
  let total = 0;
  for (const c of calls.slice(-STOP.MAX_PARAGRAPHS).reverse()) {
    const p = `${c.name}${c.isError ? ' (error)' : ''}: ${summary(c.input)}\n${c.result}`.slice(0, STOP.PARAGRAPH_CHARS);
    if (total + p.length > 20000) break;
    total += p.length;
    out.unshift(p);
  }
  return out;
}

function statePath(sid) {
  return join(dataDir(), 'stop', `${String(sid).replace(/[^\w.-]/g, '_')}.json`);
}

function lastBlocked(sid) {
  try {
    return JSON.parse(readFileSync(statePath(sid), 'utf8')).blocked === true;
  } catch {
    return false;
  }
}

function remember(sid, blocked) {
  if (!sid) return;
  try {
    mkdirSync(join(dataDir(), 'stop'), { recursive: true });
    writeFileSync(statePath(sid), JSON.stringify({ blocked, ts: new Date().toISOString() }));
  } catch {}
}

export async function handler(input, ctx, { ask: askFn = ask } = {}) {
  if (input?.hook_event_name !== 'Stop') return { action: 'none' };
  const sid = input.session_id ?? ctx.sessionId;
  if (input.stop_hook_active) {
    if (sid && lastBlocked(sid)) remember(sid, false);
    return { action: 'none', would: { action: 'none', skip: 'stop_hook_active' } };
  }
  if (sid && lastBlocked(sid)) {
    remember(sid, false);
    return { action: 'none', would: { action: 'none', skip: 'blocked_last_time' } };
  }
  const entries = readTail(input.transcript_path);
  const response = String(input.last_assistant_message || lastAssistantText(entries));
  if (response.length < STOP.MIN_CHARS) return { action: 'none', would: { action: 'none', skip: 'short' } };
  const paras = paragraphs(turnToolCalls(entries).filter((c) => !secretSource(c.input)));
  if (!paras.length) return { action: 'none', would: { action: 'none', skip: 'no_evidence' } };
  const list = claims(response);
  if (!list.length) return { action: 'none', would: { action: 'none', skip: 'no_claims' } };

  const questions = { ...STOP.questions };
  list.forEach((c, i) => (questions[`claim_${i}`] = STOP.claim(c)));
  const r = await askFn({
    state: {
      request: lastUserPrompt(entries).slice(0, 2000),
      response_requirement: STOP.RESPONSE_REQUIREMENT,
      paragraphs: paras,
      candidate_response: response.slice(0, 6000),
    },
    questions,
    feature: 'stop',
    sessionId: sid,
    timeoutMs: STOP.TIMEOUT_MS,
  });
  const base = { claims: list.length, paragraphs: paras.length };
  if (!r?.ok) return { action: 'none', would: { action: 'none', ...base }, error: String(r?.error || 'jev failed') };

  const p = (id) => Number(r.answers[id]?.noul);
  const risk = p('declines') >= 0.5 ? p('answerable') : 1 - p('supported');
  const scores = list.map((_, i) => p(`claim_${i}`));
  const weak = list.filter((_, i) => scores[i] < STOP.CLAIM_UNSUPPORTED);
  const would = {
    ...base,
    answerable: round(p('answerable')),
    declines: round(p('declines')),
    supported: round(p('supported')),
    risk: round(risk),
    min_claim: round(Math.min(...scores)),
    unsupported: weak.length,
  };
  const block = risk >= STOP.REVIEW_AT && weak.length > 0;
  remember(sid, block && ctx.live);
  if (!block) return { action: 'none', would: { action: 'none', ...would } };
  const quoted = weak.map((c) => `"${c}"`).join('; ');
  const reason = `No tool output in this turn shows these claims: ${quoted}. Check them with a tool, or say plainly that they are unverified.`;
  return { action: 'block', would: { action: 'block', ...would }, output: { decision: 'block', reason } };
}

function isMain() {
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
}

if (isMain()) await runHook('stop', handler, { timeoutMs: 9000 });
