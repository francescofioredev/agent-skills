import { WINDOW } from '../../lib/questions/tools.mjs';
import { MAX_WINDOWS, selectLines, toRanges } from '../../lib/select.mjs';
import { fail, lineText, readSource, round } from './_shared/io.mjs';

export default {
  name: 'find_in',
  description:
    `Use instead of reading a long file, log or text with Read or Grep when you need only the lines that answer one question. Returns those line ranges with their text and a verdict: found, "not here", or unsettled (then read it yourself). At most ${MAX_WINDOWS * WINDOW} lines. Not for counting, dates or multi-step reasoning.`,
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'The question the lines should answer.' },
      path: { type: 'string', description: 'File to search (absolute, or relative to the working directory).' },
      text: { type: 'string', description: 'Text to search instead of a file.' },
      context: { type: 'integer', minimum: 0, maximum: 20, description: 'Lines of context around each hit (default 2).' },
      max_lines: { type: 'integer', minimum: 1, maximum: 200, description: 'Most hit lines to keep before context (default 20).' },
    },
    required: ['query'],
  },
  async handler(args, ctx = {}) {
    const src = readSource(args);
    if (!src.ok) return src;
    const r = await selectLines({ text: src.text, query: args.query, feature: ctx.feature || 'find_in', maxKeep: args.max_lines ?? 20 });
    if (!r.ok) return fail(`find_in: ${r.error}`);
    const lines = src.text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
    const pad = args.context ?? 2;
    const wide = [];
    for (const [s, e] of r.keep) for (let n = Math.max(1, s - pad); n <= Math.min(lines.length, e + pad); n++) wide.push(n);
    const verdict = r.found === true ? 'found' : r.found === false ? 'not here' : 'unsettled';
    const out = {
      verdict,
      p_found: r.p_found,
      lines_total: r.lines_total,
      ranges: toRanges(wide).map(([start, end]) => ({ start, end, text: lineText(lines, [start, end]) })),
      usd: round(r.usd, 6),
    };
    if (src.path) out.path = src.path;
    if (verdict === 'unsettled') out.note = 'Unsettled: the ranges are the best guesses; read the file yourself before relying on them.';
    if (r.errors) out.errors = r.errors;
    return out;
  },
};
