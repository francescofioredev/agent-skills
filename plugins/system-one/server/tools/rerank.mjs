import { ask } from '../../lib/providers/jev.mjs';
import { NOUL_HIGH, NOUL_LOW, rerankQuestion } from '../../lib/questions/tools.mjs';
import { fail, providerError, round } from './_shared/io.mjs';

const SHORTLIST = 30;
const MAX_CANDIDATES = 2000;
const MAX_CANDIDATE_CHARS = 4000;
const CONCURRENCY = 8;

const tokens = (s) => String(s).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];

// Okapi BM25 (k1 1.2, b 0.75) of each doc against the query.
export function bm25(query, docs) {
  const q = [...new Set(tokens(query))];
  const toks = docs.map(tokens);
  const avg = toks.reduce((n, t) => n + t.length, 0) / (toks.length || 1) || 1;
  const df = new Map();
  for (const t of toks) for (const w of new Set(t)) df.set(w, (df.get(w) || 0) + 1);
  return toks.map((t) => {
    const tf = new Map();
    for (const w of t) tf.set(w, (tf.get(w) || 0) + 1);
    let s = 0;
    for (const w of q) {
      const f = tf.get(w);
      if (!f) continue;
      const idf = Math.log(1 + (docs.length - df.get(w) + 0.5) / (df.get(w) + 0.5));
      s += (idf * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * t.length) / avg));
    }
    return s;
  });
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  return out;
}

export default {
  name: 'rerank',
  description:
    'Use instead of reading each one yourself when you have many candidates (search hits, files, issues, snippets) and need the few that match what you are looking for. Returns the top candidates with p_match, after a keyword shortlist of 30 and one yes/no check each; unsettled ones need your own look.',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'What you are looking for.' },
      candidates: {
        type: 'array',
        description: 'Strings, or {id, text} objects.',
        items: { anyOf: [{ type: 'string' }, { type: 'object', properties: { id: { type: 'string' }, text: { type: 'string' } }, required: ['text'] }] },
      },
      top_k: { type: 'integer', minimum: 1, maximum: 30, description: 'How many to return (default 5).' },
    },
    required: ['query', 'candidates'],
  },
  async handler(args, ctx = {}) {
    const feature = ctx.feature || 'rerank';
    if (typeof args.query !== 'string' || !args.query.trim()) return fail('query is empty');
    if (!Array.isArray(args.candidates) || !args.candidates.length) return fail('candidates is empty');
    if (args.candidates.length > MAX_CANDIDATES) return fail(`too many candidates: at most ${MAX_CANDIDATES}`);
    const cands = args.candidates.map((c, i) =>
      typeof c === 'string' ? { id: String(i), text: c } : { id: String(c?.id ?? i), text: String(c?.text ?? '') },
    );
    const scores = bm25(args.query, cands.map((c) => c.text));
    const short = cands
      .map((c, i) => ({ ...c, bm25: scores[i], index: i }))
      .sort((a, b) => b.bm25 - a.bm25 || a.index - b.index)
      .slice(0, SHORTLIST);

    const results = await pool(short, CONCURRENCY, (c) =>
      ask({ state: { query: args.query, candidate: c.text.slice(0, MAX_CANDIDATE_CHARS) }, questions: rerankQuestion, feature, timeoutMs: 10000 }),
    );
    let usd = 0;
    const errors = [];
    const ranked = [];
    short.forEach((c, i) => {
      const r = results[i];
      if (!r.ok) return errors.push(r.error);
      usd += r.usd;
      const p = Number(r.answers.match?.noul) || 0;
      ranked.push({ id: c.id, text: c.text, p_match: round(p), bm25: round(c.bm25), unsettled: p > NOUL_LOW && p < NOUL_HIGH });
    });
    if (!ranked.length) return fail(`rerank: ${providerError(errors[0])}`);
    ranked.sort((a, b) => b.p_match - a.p_match || b.bm25 - a.bm25);
    const out = { results: ranked.slice(0, args.top_k ?? 5), shortlisted: short.length, total: cands.length, usd: round(usd, 6) };
    if (errors.length) out.errors = errors;
    return out;
  },
};
