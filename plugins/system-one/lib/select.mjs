// Query-aware line selection with Jev (cookbook semantic_find), in windows of 255 lines.
// Lines are 1-based; found null means unsettled.
// Returns {ok, found, p_found, keep: [[start, end]], lines_total, usage, usd}.
import { ask } from './providers/jev.mjs';
import { ABSENT, FOUND, WINDOW, findQuestions, numbered } from './questions/tools.mjs';

export const MAX_WINDOWS = 64;
const MAX_LINE_CHARS = 500;
const CONCURRENCY = 8;

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  return out;
}

export function toRanges(lines) {
  const sorted = [...new Set(lines)].sort((a, b) => a - b);
  const ranges = [];
  for (const n of sorted) {
    const last = ranges.at(-1);
    if (last && n <= last[1] + 1) last[1] = n;
    else ranges.push([n, n]);
  }
  return ranges;
}

export async function selectLines({ text, query, feature, sessionId, maxKeep = 40, timeoutMs = 20000 } = {}) {
  if (typeof text !== 'string' || !text.length) return { ok: false, error: 'text is empty' };
  if (typeof query !== 'string' || !query.trim()) return { ok: false, error: 'query is empty' };
  const lines = text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  const windows = [];
  for (let s = 0; s < lines.length; s += WINDOW) windows.push(s);
  if (windows.length > MAX_WINDOWS) {
    return { ok: false, error: `too long: ${lines.length} lines, at most ${MAX_WINDOWS * WINDOW}` };
  }

  const results = await pool(windows, CONCURRENCY, async (start) => {
    const chunk = lines.slice(start, start + WINDOW).map((l) => (l.length > MAX_LINE_CHARS ? `${l.slice(0, MAX_LINE_CHARS)}…` : l));
    const size = chunk.length;
    // A Choice needs two options.
    if (size === 1) chunk.push('');
    const r = await ask({ state: numbered(chunk), questions: findQuestions(query, chunk.length), feature, sessionId, timeoutMs });
    return { start, size, r };
  });

  const usage = { input_tokens: 0, output_tokens: 0 };
  let usd = 0;
  let pFound = 0;
  const errors = [];
  const scored = [];
  for (const { start, size, r } of results) {
    if (!r.ok) {
      errors.push(r.error);
      continue;
    }
    usage.input_tokens += r.usage.input_tokens;
    usage.output_tokens += r.usage.output_tokens;
    usd += r.usd;
    const pExists = Number(r.answers.exists?.noul) || 0;
    pFound = Math.max(pFound, pExists);
    if (pExists < ABSENT) continue;
    const probs = Object.entries(r.answers.where?.probabilities || {})
      .map(([id, p]) => [Number(id.slice(1)), Number(p) || 0])
      .filter(([i]) => Number.isInteger(i) && i < size)
      .sort((a, b) => b[1] - a[1]);
    const top = probs[0]?.[1] ?? 0;
    for (const [i, p] of probs) {
      if (p < Math.max(0.05, top * 0.2)) break;
      scored.push({ line: start + i + 1, score: p * pExists });
    }
  }
  if (errors.length === results.length) return { ok: false, error: errors[0], lines_total: lines.length };

  let found;
  if (pFound >= FOUND) found = true;
  else if (pFound < ABSENT && !errors.length) found = false;
  else found = null;
  const keep = found === false ? [] : toRanges(scored.sort((a, b) => b.score - a.score).slice(0, maxKeep).map((s) => s.line));
  const out = { ok: true, found, p_found: Math.round(pFound * 1000) / 1000, keep, lines_total: lines.length, usage, usd };
  if (errors.length) out.errors = errors;
  return out;
}
