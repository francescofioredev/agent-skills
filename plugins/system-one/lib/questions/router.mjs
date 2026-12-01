import { createHash } from 'node:crypto';
import { ask } from '../providers/jev.mjs';

// Cookbook thresholds, except FITS raised to 0.5 on the router eval (needless loads 0.48 to 0.28).
export const SHORTLIST = 3;
export const ACTION_THRESHOLD = 0.3;
export const NAMED_THRESHOLD = 0.5;
export const FITS_THRESHOLD = 0.5;
export const SETTLED = 0.7;
export const MAX_OPTIONS = 255;
export const PROMPT_CHARS = 4000;
export const MIN_WORDS = 4;
export const NONE = 'none_of_these';

const GATES = {
  'gate::acts_on_user_system':
    "Is the assistant being asked to act on the user's files, accounts, devices, or online services, rather than only to explain or advise?",
  'gate::would_follow_documented_procedure':
    'Would a careful expert answering this consult a specific documented procedure or set of commands, rather than answering from general understanding?',
  'gate::prose_suffices':
    "Could a knowledgeable generalist fully satisfy this request in prose, with no tools, no documentation, and no access to the user's files or accounts?",
};
const INVERTED = new Set(['gate::prose_suffices']);
const NAMED = 'Does the request ask for a specific named tool, format, template, or method to be used, rather than for general help?';

const MACHINE = /^\s*<(command-|task-notification|system-reminder|local-command|bash-(input|stdout|stderr)|user-prompt-submit-hook)/;

// Returns why a prompt is not worth a provider call, or null.
export function skipReason(prompt) {
  const p = String(prompt ?? '').trim();
  if (!p) return 'empty';
  if (p.startsWith('/')) return 'slash';
  if (MACHINE.test(p)) return 'payload';
  if (p.split(/\s+/).length < MIN_WORDS) return 'short';
  return null;
}

export function oneLine(text, max = 160) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  const s = /^(.+?[.!?])(\s|$)/.exec(t)?.[1] ?? t;
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

// Deterministic per prompt, so recorded fixtures replay.
export function shuffle(list, seed) {
  let h = createHash('sha256').update(String(seed)).digest().readUInt32LE(0);
  const rnd = () => {
    h = (h + 0x6d2b79f5) >>> 0;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function usable(roster) {
  const seen = new Set();
  const out = [];
  for (const e of Array.isArray(roster) ? roster : []) {
    if (!e?.name || seen.has(e.name) || e.name === NONE) continue;
    seen.add(e.name);
    out.push(e);
    if (out.length >= MAX_OPTIONS) break;
  }
  return out;
}

const describe = (e) => e.description_full || e.description || e.name;

export function pass1Questions(roster, seed) {
  const criteria = {};
  for (const e of shuffle(roster, seed)) criteria[e.name] = oneLine(describe(e)) || e.name;
  const q = {
    which: {
      type: 'choice',
      instructions: "Which of these skills, if any, is the right one to load to help with the user's latest request?",
      criteria,
    },
    named: { type: 'noul', instructions: NAMED },
  };
  for (const [k, instructions] of Object.entries(GATES)) q[k] = { type: 'noul', instructions };
  return q;
}

export function pass2Questions(cands, seed) {
  const criteria = {};
  for (const e of shuffle(cands, `${seed}:2`)) criteria[e.name] = describe(e);
  criteria[NONE] = "None of these does the specific thing the user's request asks for.";
  const q = {
    which: {
      type: 'choice',
      instructions:
        "Exactly one of these skills is the right one to load for the user's latest request, unless none of them fits. Which one? Read what each actually does, not just its name.",
      criteria,
    },
  };
  for (const e of cands) {
    q[`fits::${e.name}`] = {
      type: 'noul',
      instructions: `Does the skill '${e.name}' do the specific thing the user's request asks for? It is described as: ${describe(e)}`,
    };
  }
  return q;
}

export function hintText(picks) {
  return `<skill_relevance>Relevant to the current request: ${picks.join(', ')}. Ignore this if it does not fit what the user actually asked for.</skill_relevance>`;
}

const r3 = (x) => Math.round(x * 1000) / 1000;
const noul = (a) => Number(a?.noul) || 0;

export function gates(answers) {
  const vals = Object.keys(GATES).map((k) => (INVERTED.has(k) ? 1 - noul(answers[k]) : noul(answers[k])));
  return { action: vals.reduce((s, v) => s + v, 0) / vals.length, named: noul(answers.named) };
}

// Two cookbook passes over the roster. Never throws; a provider failure comes back as `error` with no picks.
export async function suggest({ prompt, roster, sessionId = null, feature = 'router', budget = () => true, timeoutMs = 1500 }) {
  const out = { picks: [], probs: {}, unsettled: false, hint: null, usd: 0, error: null };
  const skip = skipReason(prompt);
  if (skip) return { ...out, skip };
  const list = usable(roster);
  if (!list.length) return { ...out, skip: 'no roster' };
  const request = String(prompt ?? '').slice(0, PROMPT_CHARS);
  const seed = createHash('sha256').update(request).digest('hex').slice(0, 16);
  const state = { request, recent_context: '' };

  const p1 = await ask({ state, questions: pass1Questions(list, seed), feature, sessionId, timeoutMs });
  if (!p1.ok) return { ...out, error: p1.error };
  out.usd += p1.usd || 0;
  const g = gates(p1.answers);
  const dist = p1.answers.which?.probabilities || {};
  const ranked = list
    .map((e) => ({ e, p: Number(dist[e.name]) || 0 }))
    .sort((a, b) => b.p - a.p || (a.e.name < b.e.name ? -1 : 1))
    .slice(0, SHORTLIST);
  out.probs = { action: r3(g.action), named: r3(g.named), top: Object.fromEntries(ranked.map((x) => [x.e.name, r3(x.p)])) };
  if (g.action < ACTION_THRESHOLD && g.named < NAMED_THRESHOLD) return out;
  if (!budget()) return { ...out, error: 'budget' };

  const cands = ranked.map((x) => x.e);
  const p2 = await ask({ state, questions: pass2Questions(cands, seed), feature, sessionId, timeoutMs });
  if (!p2.ok) return { ...out, error: p2.error };
  out.usd += p2.usd || 0;
  const fits = Object.fromEntries(cands.map((e) => [e.name, noul(p2.answers[`fits::${e.name}`])]));
  const winner = p2.answers.which?.choice;
  out.probs.fits = Object.fromEntries(Object.entries(fits).map(([k, v]) => [k, r3(v)]));
  out.probs.none = r3(Number(p2.answers.which?.probabilities?.[NONE]) || 0);
  const best = Math.max(...Object.values(fits));
  out.unsettled = best >= FITS_THRESHOLD && best < SETTLED;
  if (!winner || winner === NONE || !(winner in fits) || fits[winner] < FITS_THRESHOLD) return out;
  const rest = Object.entries(fits)
    .filter(([k, v]) => k !== winner && v >= FITS_THRESHOLD)
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k);
  out.picks = [winner, ...rest].slice(0, SHORTLIST);
  out.hint = hintText(out.picks);
  return out;
}
