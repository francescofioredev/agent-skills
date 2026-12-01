// Claude list prices in USD per million tokens, from the claude-api skill "Current Models" table (cached 2026-11-03).
// Cache writes cost 1.25x input (5 min TTL) or 2x (1 h TTL); reads 0.1x, 0.05x on Opus 5.5 and Sonnet 5.5, 0.025x on Fable and Mythos 5.1 and 5.2.
export const PRICES_SOURCE = 'claude-api skill, Current Models (cached 2026-11-03), shared/prompt-caching.md';

const P = {
  'claude-fable-5-2': [8, 40, 0.025],
  'claude-mythos-5-2': [8, 40, 0.025],
  'claude-fable-5-1': [10, 50, 0.025],
  'claude-mythos-5-1': [10, 50, 0.025],
  'claude-fable-5': [10, 50, 0.1],
  'claude-opus-5-5': [4, 20, 0.05],
  'claude-opus-5': [5, 25, 0.1],
  'claude-opus-4-8': [5, 25, 0.1],
  'claude-opus-4-7': [5, 25, 0.1],
  'claude-opus-4-6': [5, 25, 0.1],
  'claude-sonnet-5-5': [2, 10, 0.05],
  'claude-sonnet-5': [2, 10, 0.1],
  'claude-sonnet-4-6': [3, 15, 0.1],
  'claude-haiku-5-5': [0.1, 0.5, 0.1],
  'claude-haiku-4-5': [1, 5, 0.1],
};
const FAST = { 'claude-opus-5-5': [8, 40] };
const HAIKU_LONG = { 'claude-haiku-5-5': [0.5, 2.5, 100_000] };
const DEFAULT = 'claude-opus-5-5';

// Strip date suffixes and context tags so "claude-sonnet-4-6-20260101" or "claude-opus-5-5[1m]" find their row.
export function priceKey(model) {
  const m = String(model || '').replace(/\[.*?\]$/, '').replace(/-\d{8}$/, '');
  if (P[m]) return m;
  return Object.keys(P).sort((a, b) => b.length - a.length).find((k) => m.startsWith(k)) || null;
}

// USD for one assistant message's usage block.
export function costOf(model, u = {}) {
  const key = priceKey(model);
  const k = key || DEFAULT;
  let [inp, out, readX] = P[k];
  if (u.speed === 'fast' && FAST[k]) [inp, out] = FAST[k];
  const fresh = u.input_tokens || 0;
  const read = u.cache_read_input_tokens || 0;
  const w1h = u.cache_creation?.ephemeral_1h_input_tokens || 0;
  const w5m = u.cache_creation ? u.cache_creation.ephemeral_5m_input_tokens || 0 : u.cache_creation_input_tokens || 0;
  if (HAIKU_LONG[k] && fresh + read + w5m + w1h > HAIKU_LONG[k][2]) [inp, out] = HAIKU_LONG[k];
  const usd = (fresh * inp + w5m * inp * 1.25 + w1h * inp * 2 + read * inp * readX + (u.output_tokens || 0) * out) / 1e6;
  return { usd, price_unknown: !key };
}
