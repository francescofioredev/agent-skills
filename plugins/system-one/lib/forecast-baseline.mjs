// Baselines for time-to-limit on Claude rate-limit windows, from ~/.claude/usage/rate-limits.jsonl rows.
const MIN_SPAN_S = 300;
const WEEK_S = 7 * 86400;
const sec = (ts) => (typeof ts === 'number' ? ts : Math.floor(Date.parse(ts) / 1000));

// Rows of one window since its current reset, oldest first; rows whose resets_at drifts by under a minute count as the same window.
export function currentWindow(samples, window) {
  const rows = samples.filter((s) => s.window === window && s.used_percentage != null).map((s) => ({ ...s, ts: sec(s.ts) })).sort((a, b) => a.ts - b.ts);
  if (!rows.length) return [];
  const last = rows.at(-1);
  return rows.filter((r) => r.resets_at == null ? last.resets_at == null : Math.abs(r.resets_at - last.resets_at) < 60);
}

// Linear burn from the first sample of the current window to now, as the statusline draws it.
export function burnRate(samples, { window = 'five_hour', now = Math.floor(Date.now() / 1000) } = {}) {
  const rows = currentWindow(samples, window);
  if (!rows.length) return { pct_per_hour: null, eta: null, resets_at: null, hits_before_reset: false };
  const first = rows[0];
  const last = rows.at(-1);
  const resets_at = last.resets_at ?? null;
  if (resets_at != null && resets_at <= now) return { pct_per_hour: 0, eta: null, resets_at, hits_before_reset: false };
  const span = now - first.ts;
  if (span < MIN_SPAN_S) return { pct_per_hour: null, eta: null, resets_at, hits_before_reset: false };
  const rate = (last.used_percentage - first.used_percentage) / span;
  if (rate <= 0) return { pct_per_hour: Math.max(0, rate * 3600), eta: null, resets_at, hits_before_reset: false };
  const eta = Math.round(now + (100 - last.used_percentage) / rate);
  return { pct_per_hour: rate * 3600, eta, resets_at, hits_before_reset: resets_at == null || eta < resets_at };
}

// Seasonal naive for seven_day: this week follows last week's increments from the same offset into the window.
export function seasonalNaive(samples, { now = Math.floor(Date.now() / 1000) } = {}) {
  const rows = samples.filter((s) => s.window === 'seven_day' && s.used_percentage != null).map((s) => ({ ...s, ts: sec(s.ts) })).sort((a, b) => a.ts - b.ts);
  const current = currentWindow(rows, 'seven_day');
  if (!current.length || current.at(-1).resets_at == null) return { ...burnRate(samples, { window: 'seven_day', now }), method: 'burn' };
  const resets_at = current.at(-1).resets_at;
  const prevReset = resets_at - WEEK_S;
  const prev = rows.filter((r) => r.resets_at != null && Math.abs(r.resets_at - prevReset) < 3600);
  if (prev.length < 2) return { ...burnRate(samples, { window: 'seven_day', now }), method: 'burn' };
  // Last week's usage at a given offset before its reset, stepwise.
  const at = (offset) => { let v = 0; for (const r of prev) if (prevReset - r.ts >= offset) v = r.used_percentage; return v; };
  const nowPct = current.at(-1).used_percentage;
  const base = at(resets_at - now);
  let eta = null;
  for (const r of prev) {
    const offset = prevReset - r.ts;
    if (offset >= resets_at - now) continue;
    if (nowPct + (r.used_percentage - base) >= 100) { eta = resets_at - offset; break; }
  }
  const projected = nowPct + (prev.at(-1).used_percentage - base);
  const hours = (resets_at - now) / 3600;
  return { pct_per_hour: hours > 0 ? Math.max(0, projected - nowPct) / hours : 0, eta, resets_at, hits_before_reset: eta != null && eta < resets_at, method: 'seasonal-naive' };
}
