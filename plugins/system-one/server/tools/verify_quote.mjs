import { selectLines } from '../../lib/select.mjs';
import { ask } from '../../lib/providers/jev.mjs';
import { AUTO_ACCEPT, CITATION_VERDICT, WINDOW, citationQuestion } from '../../lib/questions/tools.mjs';
import { fail, lineText, providerError, readSource, round } from './_shared/io.mjs';

const CONTEXT = 3;

export const normalize = (s) =>
  String(s)
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[“”„‟]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();

// Lines (1-based) spanned by an exact normalised match, or null.
function exactMatch(lines, quote) {
  const q = normalize(quote);
  if (!q) return null;
  let flat = '';
  const owner = [];
  lines.forEach((l, i) => {
    const n = normalize(l);
    if (!n) return;
    if (flat) {
      flat += ' ';
      owner.push(i + 1);
    }
    for (let k = 0; k < n.length; k++) owner.push(i + 1);
    flat += n;
  });
  const at = flat.indexOf(q);
  if (at < 0) return null;
  return [owner[at], owner[at + q.length - 1]];
}

export default {
  name: 'verify_quote',
  description:
    'Use instead of re-reading the source yourself when you need to check that a quote or claim is really backed by a file or text. Returns verified, contradicted or unsupported: an exact match is checked in code, otherwise a model reads the closest section. Unsettled means check it yourself.',
  inputSchema: {
    type: 'object',
    properties: {
      quote: { type: 'string', description: 'The quoted text as cited.' },
      claim: { type: 'string', description: 'What the quote is cited as saying, if it differs from the quote.' },
      path: { type: 'string', description: 'Source file.' },
      text: { type: 'string', description: 'Source text instead of a file.' },
    },
    required: ['quote'],
  },
  async handler(args, ctx = {}) {
    const feature = ctx.feature || 'verify_quote';
    if (typeof args.quote !== 'string' || !normalize(args.quote)) return fail('quote is empty');
    const src = readSource(args);
    if (!src.ok) return src;
    const lines = src.text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
    const hit = exactMatch(lines, args.quote);
    if (hit && !args.claim) return { verdict: 'verified', method: 'exact', lines: hit, text: lineText(lines, hit), usd: 0 };

    let usd = 0;
    let span = [1, lines.length];
    if (lines.length > WINDOW) {
      if (hit) span = hit;
      else {
        const s = await selectLines({ text: src.text, query: args.quote, feature, maxKeep: 5 });
        if (!s.ok) return fail(`verify_quote: ${providerError(s.error)}`);
        usd += s.usd;
        if (!s.keep.length) return { verdict: 'unsupported', method: 'search', p_found: s.p_found, usd: round(usd, 6) };
        span = [s.keep[0][0], s.keep.at(-1)[1]];
      }
      span = [Math.max(1, span[0] - CONTEXT), Math.min(lines.length, span[1] + CONTEXT)];
      if (span[1] - span[0] >= WINDOW) span[1] = span[0] + WINDOW - 1;
    }
    const section = lines.slice(span[0] - 1, span[1]).join('\n');
    const r = await ask({ state: { claim: args.claim || args.quote, section }, questions: citationQuestion, feature, timeoutMs: 15000 });
    if (!r.ok) return fail(`verify_quote: ${providerError(r.error)}`);
    usd += r.usd;
    const a = r.answers.relation;
    const confidence = Number(a.confidence) || 0;
    return {
      verdict: confidence >= AUTO_ACCEPT ? CITATION_VERDICT[a.choice] ?? 'unsettled' : 'unsettled',
      method: 'jev',
      relation: a.choice,
      confidence: round(confidence),
      probabilities: Object.fromEntries(Object.entries(a.probabilities || {}).map(([k, v]) => [k, round(v)])),
      lines: span,
      exact_quote_found: Boolean(hit),
      usd: round(usd, 6),
    };
  },
};
