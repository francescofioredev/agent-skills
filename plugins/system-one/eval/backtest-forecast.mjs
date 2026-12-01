#!/usr/bin/env node
// Backtest time-to-limit forecasts on closed rate-limit windows: burn rate, seasonal naive and Clairic forecast.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { burnRate, seasonalNaive } from '../lib/forecast-baseline.mjs';
import { args, isMain, loadImpl, readJsonl, round, share } from './lib/util.mjs';

export const WINDOW_S = { five_hour: 5 * 3600, seven_day: 7 * 86400 };
// Clairic horizons stop at 64 steps, so each window is resampled to a fixed grid.
export const STEP_S = { five_hour: 600, seven_day: 4 * 3600 };
export const CUTOFFS = [0.25, 0.5, 0.75];
const sec = (ts) => (typeof ts === 'number' ? ts : Math.floor(Date.parse(ts) / 1000));

// Windows whose reset has passed, with the last reading before reset as truth.
export function closedWindows(samples, window, now) {
  const groups = new Map();
  for (const s of samples) {
    if (s.window !== window || s.resets_at == null || s.used_percentage == null) continue;
    const key = `${s.account || 'default'}|${Math.round(s.resets_at / 60)}`;
    (groups.get(key) || groups.set(key, []).get(key)).push({ ...s, ts: sec(s.ts) });
  }
  return [...groups.values()].filter((g) => g[0].resets_at <= now).map((g) => {
    g.sort((a, b) => a.ts - b.ts);
    const last = g.at(-1);
    return { account: last.account || 'default', window, resets_at: last.resets_at, rows: g, final: last.used_percentage, hit: g.some((r) => r.used_percentage >= 100) };
  }).sort((a, b) => a.resets_at - b.resets_at);
}

// Step-filled readings on the grid from the window start up to the cutoff.
export function grid(rows, window, resets_at, cutoff) {
  const step = STEP_S[window];
  const start = resets_at - WINDOW_S[window];
  const out = [];
  let v = 0;
  let i = 0;
  for (let t = start; t <= cutoff; t += step) {
    while (i < rows.length && rows[i].ts <= t) v = rows[i++].used_percentage;
    out.push({ t, v });
  }
  return out;
}

const atReset = (pct, pctPerHour, hours) => Math.min(100, pct + Math.max(0, pctPerHour || 0) * hours);

export function baselinePredictions(history, w, cutoff) {
  const seen = history.filter((s) => sec(s.ts) <= cutoff);
  const mine = seen.filter((s) => s.window === w.window && (s.account || 'default') === w.account);
  const nowPct = w.rows.filter((r) => r.ts <= cutoff).at(-1)?.used_percentage ?? 0;
  const hours = (w.resets_at - cutoff) / 3600;
  const b = burnRate(mine, { window: w.window, now: cutoff });
  const out = { burn: { final: atReset(nowPct, b.pct_per_hour, hours), hit: b.hits_before_reset } };
  if (w.window === 'seven_day') {
    const s = seasonalNaive(mine, { now: cutoff });
    out[s.method === 'seasonal-naive' ? 'seasonal_naive' : 'seasonal_naive_fallback'] = { final: atReset(nowPct, s.pct_per_hour, hours), hit: s.hits_before_reset };
  }
  return out;
}

// Accepts numbers or {value|mean|yhat|prediction} items.
export function parseForecast(x) {
  const arr = Array.isArray(x) ? x : x?.values || x?.forecast || x?.predictions || [];
  return arr.map((p) => Number(typeof p === 'object' && p ? p.value ?? p.mean ?? p.yhat ?? p.prediction : p)).filter(Number.isFinite);
}

export function clairicPrediction(values, nowPct) {
  if (!values.length) return null;
  const capped = values.map((v) => Math.min(100, Math.max(nowPct, v)));
  return { final: capped.at(-1), hit: values.some((v) => v >= 100) };
}

// Fixture: {forecasts: [{account, window, resets_at, cutoff, values: [...]}]}.
export function fixtureClairic(fixture) {
  const idx = new Map((fixture.forecasts || []).map((f) => [`${f.account}|${f.window}|${f.resets_at}|${f.cutoff}`, f.values]));
  return { source: fixture.source || 'fixture', async forecast({ account, window, resets_at, cutoff }) { return idx.get(`${account}|${window}|${resets_at}|${cutoff}`) ?? null; } };
}

// Live: core's Clairic provider; it reads Cloudflare credentials itself and fails with a reason, never an empty answer.
export async function liveClairic(model = '@cf/clairic/forecast-flash') {
  const p = new URL('../lib/providers/clairic.mjs', import.meta.url);
  if (!fs.existsSync(p)) throw new Error('clairic provider not landed: lib/providers/clairic.mjs is missing');
  const clairic = await import(p.href);
  return {
    source: `live ${model}`,
    async forecast({ series, window, horizon }) {
      const state = `Rate-limit used_percentage of the Claude ${window} window, one reading per ${STEP_S[window] / 60} minutes:\n${series.map((s) => s.v).join('\n')}`;
      const r = await clairic.run({ state, fields: { usage: { type: 'forecast', horizon, interval: 'step' } }, feature: 'eval-backtest', timeoutMs: 30000, model });
      if (!r.ok) throw new Error(r.error);
      return parseForecast(r.result?.usage ?? r.answers?.usage ?? r.result);
    },
  };
}

function score(preds) {
  const n = preds.length;
  return {
    n,
    mae_final: n ? round(preds.reduce((s, p) => s + Math.abs(p.final - p.truth_final), 0) / n, 2) : null,
    hit_accuracy: share(preds.filter((p) => p.hit === p.truth_hit).length, n),
    hits_true: preds.filter((p) => p.truth_hit).length,
    hits_predicted: preds.filter((p) => p.hit).length,
  };
}

export async function backtest(samples, { now = Math.floor(Date.now() / 1000), clairic = null, windows = ['five_hour', 'seven_day'], cutoffs = CUTOFFS } = {}) {
  const rows = [];
  const errors = [];
  for (const window of windows) {
    for (const w of closedWindows(samples, window, now)) {
      for (const frac of cutoffs) {
        const cutoff = Math.round(w.resets_at - WINDOW_S[window] * (1 - frac));
        const nowPct = w.rows.filter((r) => r.ts <= cutoff).at(-1)?.used_percentage ?? 0;
        if (nowPct >= 100) continue;
        const base = { window, account: w.account, resets_at: w.resets_at, cutoff, frac, truth_final: w.final, truth_hit: w.hit };
        for (const [method, p] of Object.entries(baselinePredictions(samples, w, cutoff))) rows.push({ ...base, method, ...p });
        if (!clairic) continue;
        const series = grid(w.rows, window, w.resets_at, cutoff);
        const horizon = Math.min(64, Math.ceil((w.resets_at - cutoff) / STEP_S[window]));
        try {
          const values = await clairic.forecast({ account: w.account, window, resets_at: w.resets_at, cutoff, series, horizon });
          const p = values && clairicPrediction(parseForecast(values), nowPct);
          if (p) rows.push({ ...base, method: 'clairic', ...p });
        } catch (e) { errors.push(String(e?.message || e).slice(0, 200)); }
      }
    }
  }
  const methods = {};
  for (const window of windows) {
    for (const m of new Set(rows.filter((r) => r.window === window).map((r) => r.method))) {
      (methods[window] ??= {})[m] = score(rows.filter((r) => r.window === window && r.method === m));
    }
  }
  return { windows_closed: Object.fromEntries(windows.map((w) => [w, closedWindows(samples, w, now).length])), methods, clairic: clairic?.source ?? null, clairic_errors: errors, rows };
}

async function main(argv) {
  const a = args(argv, { samples: path.join(os.homedir(), '.claude', 'usage', 'rate-limits.jsonl'), clairic: null, now: null, model: null });
  // A .json file is a fixture: {now, samples, forecasts}.
  const fixture = a.samples.endsWith('.json') ? JSON.parse(fs.readFileSync(a.samples, 'utf8')) : null;
  const samples = fixture ? fixture.samples : readJsonl(a.samples);
  let clairic = null;
  if (a.clairic === 'live') clairic = await liveClairic(a.model || undefined);
  else if (a.clairic?.endsWith('.json')) clairic = fixtureClairic(JSON.parse(fs.readFileSync(a.clairic, 'utf8')));
  else if (a.clairic) clairic = await loadImpl(a.clairic);
  const now = a.now ? sec(isNaN(a.now) ? a.now : Number(a.now)) : fixture?.now;
  const { rows, ...out } = await backtest(samples, { now, clairic });
  console.log(JSON.stringify({ samples: samples.length, predictions: rows.length, ...out }, null, 2));
}

if (isMain(import.meta.url)) await main(process.argv.slice(2));
