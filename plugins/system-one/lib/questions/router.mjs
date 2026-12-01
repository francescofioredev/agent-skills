import { createHash } from 'node:crypto';
import { ask } from '../providers/jev.mjs';

// Cookbook thresholds, except FITS raised to 0.5 on the router eval (needless loads 0.48 to 0.28).
export const SHORTLIST = 3;
export const ACTION_THRESHOLD = 0.3;
export const NAMED_THRESHOLD = 0.5;
export const FITS_THRESHOLD = 0.5;
export const CATEGORY_THRESHOLD = 0.5;
export const SETTLED = 0.7;
export const MAX_OPTIONS = 255;
export const PROMPT_CHARS = 4000;
export const MIN_WORDS = 4;
export const NONE = 'none_of_these';
export const GENERAL = 'general_conversation';

export const CATEGORIES = {
  code_and_repositories: 'Writing, reviewing, testing, running or debugging code; git, pull requests and CI.',
  web_and_visual_design: 'Designing or building web pages and user interfaces, brands, logos, diagrams or other visuals.',
  documents_and_office_files: 'Creating, reading or editing documents, slides, spreadsheets, PDFs or notes.',
  browser_and_desktop_control: 'Operating a web browser or desktop apps: navigating, clicking, filling forms, reading pages, screenshots.',
  issues_messaging_and_calendar: 'Work trackers, issues and projects, email, chat messages and calendars.',
  infrastructure_and_data: 'Servers, clusters, cloud services, deployments, domains and databases.',
  research_and_reference: 'Looking up documentation, searching the web or a knowledge base, researching a topic.',
  media_generation: 'Generating or editing images, video, audio or speech.',
  agents_and_ai_tooling: 'Agent workflows and orchestration, Claude configuration, skills, plugins, hooks and LLM APIs.',
};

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

function gateQuestions() {
  const q = { named: { type: 'noul', instructions: NAMED } };
  for (const [k, instructions] of Object.entries(GATES)) q[k] = { type: 'noul', instructions };
  return q;
}

export function pass1Questions(roster, seed, { withGates = true } = {}) {
  const criteria = {};
  for (const e of shuffle(roster, seed)) criteria[e.name] = oneLine(describe(e)) || e.name;
  const q = {
    which: {
      type: 'choice',
      instructions: "Which of these skills, if any, is the right one to load to help with the user's latest request?",
      criteria,
    },
  };
  return withGates ? { ...q, ...gateQuestions() } : q;
}

export function categoryQuestions() {
  return {
    category: {
      type: 'choice',
      instructions: "Which kind of work is the user's latest request about?",
      criteria: { ...CATEGORIES, [GENERAL]: 'A general question, explanation, advice or conversation that needs no specific tool or service.' },
    },
    ...gateQuestions(),
  };
}

// Build time, one call per roster entry: a Noul per category, since an entry can serve several.
export function entryQuestions() {
  const q = {};
  for (const [k, d] of Object.entries(CATEGORIES)) {
    q[`cat::${k}`] = { type: 'noul', instructions: `Is the tool described in the state meant for this kind of work: ${d}` };
  }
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

export const entryKey = (e) => createHash('sha256').update(`${e.name}\n${e.description || ''}`).digest('hex').slice(0, 16);

// Fills `categories` on each entry from the cache or one Jev call; a failed call leaves the entry uncategorized and uncached.
export async function categorize(entries, { cache = {}, allow = () => true, feature = 'router', concurrency = 4, timeoutMs = 4000 } = {}) {
  const groups = new Map();
  for (const e of entries) {
    const key = entryKey(e);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  const todo = [...groups.keys()].filter((k) => !Array.isArray(cache[k]));
  let usd = 0;
  let next = 0;
  const work = async () => {
    while (next < todo.length && allow()) {
      const key = todo[next++];
      const e = groups.get(key)[0];
      const r = await ask({ state: { tool: e.name, description: describe(e) }, questions: entryQuestions(), feature, sessionId: null, timeoutMs });
      if (!r.ok) continue;
      usd += r.usd || 0;
      cache[key] = Object.keys(CATEGORIES).filter((k) => noul(r.answers[`cat::${k}`]) >= CATEGORY_THRESHOLD);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, todo.length) }, work));
  for (const [key, list] of groups) if (Array.isArray(cache[key])) for (const e of list) e.categories = cache[key];
  return { cache, usd, asked: todo.length };
}

// The settled category's entries plus every uncategorized one; null means use the whole roster.
export function subsetFor(list, dist) {
  const [top, p] = Object.entries(dist || {}).sort((a, b) => b[1] - a[1])[0] || [];
  if (!top || top === GENERAL || !(top in CATEGORIES) || !(Number(p) >= SETTLED)) return null;
  const sub = list.filter((e) => !Array.isArray(e.categories) || !e.categories.length || e.categories.includes(top));
  return sub.length && sub.length < list.length ? sub : null;
}

const words = (s) => ` ${String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

const isServer = (e) => e?.kind === 'mcp' || String(e?.name).startsWith('mcp:');
const serverBase = (raw) => raw.replace(/^claude_ai_/, '').replace(/^plugin_[^_]+_/, '');
const flat = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');

// The server's distinctive tool names, normalized for whole-word matching.
export function serverTerms(e) {
  if (!isServer(e)) return [];
  const tools = /Tools: ([^]*?)\.?$/.exec(String(e.description || ''))?.[1] || '';
  return tools.split(/,\s*/).filter((t) => /[_-]/.test(t) && t.length >= 8).map(words);
}

// The MCP server a skill wraps: same plugin namespace, `mcp__<server>__` tools, or a server tool by name.
// A bare mention of the server's product name is not wrapping.
export function wrappedServer(skill, roster) {
  if (!skill || isServer(skill)) return null;
  const ns = String(skill.name).includes(':') ? flat(String(skill.name).split(':')[0]) : '';
  const desc = String(skill.description || '');
  const text = words(desc);
  for (const e of roster) {
    if (!isServer(e)) continue;
    const raw = String(e.name).replace(/^mcp:/, '');
    if (ns && ns.length >= 4 && ns === flat(serverBase(raw))) return e.name;
    if (desc.toLowerCase().includes(`mcp__${raw.toLowerCase()}__`)) return e.name;
    if (serverTerms(e).some((t) => text.includes(t))) return e.name;
  }
  return null;
}

// Ranks a wrapped server ahead of the skill that wraps it when both are among the candidates.
export function preferServer(picks, cands) {
  if (!picks.length) return picks;
  const skill = cands.find((e) => e.name === picks[0]);
  const server = wrappedServer(skill, cands);
  if (!server) return picks;
  return [server, ...picks.filter((p) => p !== server)].slice(0, SHORTLIST);
}

// Category pass, then the two cookbook passes. Never throws; a provider failure comes back as `error` with no picks.
export async function suggest({ prompt, roster, sessionId = null, feature = 'router', budget = () => true, timeoutMs = 1500 }) {
  const out = { picks: [], probs: {}, unsettled: false, hint: null, usd: 0, error: null };
  const skip = skipReason(prompt);
  if (skip) return { ...out, skip };
  const list = usable(roster);
  if (!list.length) return { ...out, skip: 'no roster' };
  const request = String(prompt ?? '').slice(0, PROMPT_CHARS);
  const seed = createHash('sha256').update(request).digest('hex').slice(0, 16);
  const state = { request, recent_context: '' };
  const call = (questions) => ask({ state, questions, feature, sessionId, timeoutMs });
  const categorized = list.some((e) => Array.isArray(e.categories));

  const p1 = await call(categorized ? categoryQuestions() : pass1Questions(list, seed));
  if (!p1.ok) return { ...out, error: p1.error };
  out.usd += p1.usd || 0;
  const g = gates(p1.answers);
  out.probs = { action: r3(g.action), named: r3(g.named) };
  let pool = list;
  let dist = p1.answers.which?.probabilities || {};
  if (categorized) {
    const cd = p1.answers.category?.probabilities || {};
    out.probs.category = Object.fromEntries(Object.entries(cd).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, v]) => [k, r3(Number(v) || 0)]));
    pool = subsetFor(list, cd) || list;
    out.probs.pool = pool.length;
  }
  if (g.action < ACTION_THRESHOLD && g.named < NAMED_THRESHOLD) return out;
  if (!budget()) return { ...out, error: 'budget' };

  if (categorized && pool.length > SHORTLIST) {
    const pb = await call(pass1Questions(pool, seed, { withGates: false }));
    if (!pb.ok) return { ...out, error: pb.error };
    out.usd += pb.usd || 0;
    dist = pb.answers.which?.probabilities || {};
    if (!budget()) return { ...out, error: 'budget' };
  }
  const ranked = pool
    .map((e) => ({ e, p: Number(dist[e.name]) || 0 }))
    .sort((a, b) => b.p - a.p || (a.e.name < b.e.name ? -1 : 1))
    .slice(0, SHORTLIST);
  out.probs.top = Object.fromEntries(ranked.map((x) => [x.e.name, r3(x.p)]));

  const cands = ranked.map((x) => x.e);
  const p2 = await call(pass2Questions(cands, seed));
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
  const base = [winner, ...rest].slice(0, SHORTLIST);
  out.picks = preferServer(base, cands);
  if (out.picks[0] !== base[0]) out.probs.before_server = base;
  out.hint = hintText(out.picks);
  return out;
}
