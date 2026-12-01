import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { burnRate, currentWindow, seasonalNaive } from '../../lib/forecast-baseline.mjs';
import { backtest, clairicPrediction, closedWindows, fixtureClairic, parseForecast } from '../../eval/backtest-forecast.mjs';

const T = 1_790_000_000;
const H = 3600;
const row = (ts, window, pct, resets_at) => ({ ts, account: 'synthetic', window, used_percentage: pct, resets_at });

test('currentWindow keeps only rows of the latest reset', () => {
  const rows = [row(T, 'five_hour', 90, T + H), row(T + 2 * H, 'five_hour', 10, T + 6 * H), row(T + 3 * H, 'five_hour', 20, T + 6 * H + 30)];
  assert.deepEqual(currentWindow(rows, 'five_hour').map((r) => r.used_percentage), [10, 20]);
});

test('burnRate projects a linear ETA and flags a hit before reset', () => {
  const rows = [row(T, 'five_hour', 10, T + 5 * H), row(T + H, 'five_hour', 30, T + 5 * H)];
  const b = burnRate(rows, { now: T + H });
  assert.equal(b.pct_per_hour, 20);
  assert.equal(b.eta, T + H + 3.5 * H);
  assert.equal(b.hits_before_reset, true);
});

test('burnRate stays silent under five minutes and returns zero after reset', () => {
  const rows = [row(T, 'five_hour', 10, T + 5 * H), row(T + 60, 'five_hour', 12, T + 5 * H)];
  assert.equal(burnRate(rows, { now: T + 60 }).pct_per_hour, null);
  assert.equal(burnRate(rows, { now: T + 6 * H }).pct_per_hour, 0);
});

test('seasonalNaive follows last week and falls back to burn without it', () => {
  const W = 7 * 86400;
  const prev = [0, 1, 2, 3, 4, 5, 6].map((d) => row(T + d * 86400, 'seven_day', d * 20, T + W));
  const cur = [row(T + W, 'seven_day', 0, T + 2 * W), row(T + W + 2 * 86400, 'seven_day', 50, T + 2 * W)];
  const s = seasonalNaive([...prev, ...cur], { now: T + W + 2 * 86400 });
  assert.equal(s.method, 'seasonal-naive');
  assert.equal(s.hits_before_reset, true);
  assert.equal(s.eta, T + W + 5 * 86400);
  assert.equal(seasonalNaive(cur, { now: T + W + 2 * 86400 }).method, 'burn');
});

test('parseForecast and clairicPrediction read numbers or objects and cap at 100', () => {
  assert.deepEqual(parseForecast([1, { value: 2 }, { mean: 3 }, 'x']), [1, 2, 3]);
  assert.deepEqual(parseForecast({ values: [4] }), [4]);
  assert.deepEqual(clairicPrediction([40, 120], 50), { final: 100, hit: true });
  assert.equal(clairicPrediction([], 50), null);
});

test('backtest on the synthetic fixture scores every method', async () => {
  const fixture = JSON.parse(fs.readFileSync(new URL('../fixtures/measure/clairic-forecast.json', import.meta.url), 'utf8'));
  assert.equal(closedWindows(fixture.samples, 'five_hour', fixture.now).length, 3);
  const r = await backtest(fixture.samples, { now: fixture.now, clairic: fixtureClairic(fixture) });
  assert.deepEqual(r.windows_closed, { five_hour: 3, seven_day: 2 });
  assert.deepEqual(r.clairic_errors, []);
  assert.deepEqual(Object.keys(r.methods.five_hour).sort(), ['burn', 'clairic']);
  assert.ok(r.methods.seven_day.seasonal_naive.n > 0);
  assert.ok(r.methods.seven_day.seasonal_naive.mae_final < r.methods.seven_day.burn.mae_final);
});
