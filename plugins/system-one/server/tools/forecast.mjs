import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { run } from '../../lib/providers/clairic.mjs';
import { burnRate, currentWindow, seasonalNaive } from '../../lib/forecast-baseline.mjs';
import { fail, providerError, round } from './_shared/io.mjs';

const WINDOW_S = { five_hour: 5 * 3600, seven_day: 7 * 86400 };
const STEP_S = { five_hour: 600, seven_day: 4 * 3600 };
const sec = (ts) => (typeof ts === 'number' ? ts : Math.floor(Date.parse(ts) / 1000));
const iso = (s) => (s == null ? null : new Date(s * 1000).toISOString());

function readSamples(path) {
  let raw;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    return null;
  }
  const rows = [];
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    try {
      rows.push(JSON.parse(line));
    } catch {}
  }
  return rows;
}

// Step-filled readings from the window start to now, as the measure backtest builds them.
export function grid(rows, window, resetsAt, now) {
  const step = STEP_S[window];
  const out = [];
  let v = 0;
  let i = 0;
  for (let t = resetsAt - WINDOW_S[window]; t <= now; t += step) {
    while (i < rows.length && rows[i].ts <= t) v = rows[i++].used_percentage;
    out.push(v);
  }
  return out;
}

export function parseSteps(a) {
  const arr = Array.isArray(a?.steps) ? a.steps : Array.isArray(a?.value) ? a.value : [];
  return arr
    .map((p) => Number(typeof p === 'object' && p ? p.value ?? p.median ?? p.mean ?? p.p50 : p))
    .filter(Number.isFinite);
}

function baselineOf(samples, window, now) {
  const b = window === 'seven_day' ? seasonalNaive(samples, { now }) : { ...burnRate(samples, { window, now }), method: 'burn' };
  return { method: b.method, pct_per_hour: round(b.pct_per_hour, 2), eta: iso(b.eta), resets_at: iso(b.resets_at), hits_before_reset: b.hits_before_reset };
}

export default {
  name: 'forecast',
  description:
    'Forecast Claude rate-limit usage for the five_hour or seven_day window: the Clairic time-series forecast and the code baseline (burn rate, or last week seasonal naive) side by side, with the projected usage at reset and when it hits 100%. Without Cloudflare credentials it still returns the baseline.',
  inputSchema: {
    type: 'object',
    properties: {
      window: { type: 'string', enum: ['five_hour', 'seven_day'], description: 'Rate-limit window (default five_hour).' },
      samples_path: { type: 'string', description: 'JSONL of {ts, window, used_percentage, resets_at} rows (default ~/.claude/usage/rate-limits.jsonl).' },
      samples: { type: 'array', items: { type: 'object' }, description: 'Rows instead of a file.' },
      account: { type: 'string', description: 'Only rows of this account (default: the latest row\'s account).' },
      now: { type: 'number', description: 'Unix seconds to forecast from (default now).' },
    },
  },
  async handler(args, ctx = {}) {
    const window = args.window || 'five_hour';
    if (!STEP_S[window]) return fail(`unknown window: ${window}`);
    const now = Number.isFinite(args.now) ? Math.floor(args.now) : Math.floor(Date.now() / 1000);
    let samples = args.samples;
    if (!Array.isArray(samples)) {
      const p = args.samples_path || join(homedir(), '.claude', 'usage', 'rate-limits.jsonl');
      samples = readSamples(p);
      if (!samples) return fail(`no samples file: ${p}`);
    }
    samples = samples.filter((s) => s && sec(s.ts) <= now);
    const latest = samples.filter((s) => s.window === window).sort((a, b) => sec(a.ts) - sec(b.ts)).at(-1);
    if (!latest) return fail(`no ${window} samples`);
    const account = args.account ?? latest.account ?? null;
    if (account != null) samples = samples.filter((s) => (s.account ?? null) === account);

    const rows = currentWindow(samples, window);
    const nowPct = rows.at(-1)?.used_percentage ?? 0;
    const resetsAt = rows.at(-1)?.resets_at ?? null;
    const out = { window, now: iso(now), used_percentage: nowPct, resets_at: iso(resetsAt), baseline: baselineOf(samples, window, now) };
    if (resetsAt == null || resetsAt <= now) {
      out.clairic = null;
      out.note = 'No open window with a reset time; nothing to forecast.';
      return out;
    }

    const step = STEP_S[window];
    const series = grid(rows, window, resetsAt, now);
    const horizon = Math.max(1, Math.min(64, Math.ceil((resetsAt - now) / step)));
    const state = `Rate-limit used_percentage of the Claude ${window} window, one reading per ${step / 60} minutes:\n${series.join('\n')}`;
    const fields = {
      usage: { type: 'forecast', instructions: 'used_percentage at each next step', horizon, interval: 'step', min: 0, max: 100 },
    };
    const r = await run({ state, fields, feature: ctx.feature || 'forecast', timeoutMs: 30000 });
    if (!r.ok) {
      const error = providerError(r.error);
      return { content: [{ type: 'text', text: JSON.stringify({ ...out, clairic: null, error }) }], isError: true };
    }
    // Usage never falls inside a window, so each step is floored at the current reading.
    const values = parseSteps(r.answers.usage).map((v) => Math.min(100, Math.max(nowPct, v)));
    const hit = values.findIndex((v) => v >= 100);
    const last = series.length - 1;
    const stepTime = (i) => resetsAt - WINDOW_S[window] + (last + 1 + i) * step;
    out.clairic = values.length
      ? {
          at_reset: round(values.at(-1), 1),
          hits_before_reset: hit >= 0,
          eta: hit >= 0 ? iso(Math.min(resetsAt, stepTime(hit))) : null,
          steps: values.map((v) => round(v, 1)),
          step_minutes: step / 60,
          model: r.model,
          usd: round(r.usd, 6),
        }
      : null;
    if (!values.length) out.note = 'Clairic returned no forecast steps; use the baseline.';
    return out;
  },
};
