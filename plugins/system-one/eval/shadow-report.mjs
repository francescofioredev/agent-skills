#!/usr/bin/env node
// Per-feature health from <dataDir>/shadow/*.jsonl and calls-*.jsonl, with the shadow → ab gate.
import fs from 'node:fs';
import path from 'node:path';
import { args, dataDir, isMain, percentile, readJsonl, round, share } from './lib/util.mjs';

// Hook timeouts from hooks/hooks.json, in ms; trim and screen share the PostToolUse script.
export const HOOK_TIMEOUT_MS = { router: 5000, trim: 8000, screen: 8000, stop: 10000, compact: 10000 };
export const GATE = { maxErrorRate: 0.02 };

const day = (ts) => new Date(ts).toISOString().slice(0, 10);
// "jev timeout: 4000 ms" → "jev timeout"; "budget" → "budget".
export const errorKind = (e) => String(e).split(':')[0].trim();

export function loadLogs(dir, since) {
  const t0 = since ? Date.parse(since) : 0;
  const keep = (r) => Date.parse(r.ts) >= t0;
  const sdir = path.join(dir, 'shadow');
  const shadow = fs.existsSync(sdir) ? fs.readdirSync(sdir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => readJsonl(path.join(sdir, f))) : [];
  const calls = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^calls-\d{4}-\d{2}-\d{2}\.jsonl$/.test(f)).flatMap((f) => readJsonl(path.join(dir, f))) : [];
  return { shadow: shadow.filter(keep), calls: calls.filter(keep) };
}

export function report({ shadow, calls }, { dailyUsd = Number(process.env.SYSTEM_ONE_DAILY_USD ?? 1), timeouts = HOOK_TIMEOUT_MS } = {}) {
  const features = [...new Set([...shadow.map((r) => r.feature), ...calls.map((c) => c.feature)])].filter(Boolean).sort();
  const out = {};
  for (const f of features) {
    const ev = shadow.filter((r) => r.feature === f);
    const ms = ev.map((r) => Number(r.ms)).filter(Number.isFinite);
    const errors = {};
    for (const r of ev) if (r.error) errors[errorKind(r.error)] = (errors[errorKind(r.error)] || 0) + 1;
    // A budget stop is the cap working, not the hook failing, so it is left out of the error rate.
    const failed = ev.filter((r) => r.error && errorKind(r.error) !== 'budget').length;
    const spend = {};
    for (const c of calls.filter((c) => c.feature === f)) spend[day(c.ts)] = round((spend[day(c.ts)] || 0) + (Number(c.usd) || 0), 6);
    const fc = calls.filter((c) => c.feature === f);
    const cms = fc.map((c) => Number(c.ms)).filter(Number.isFinite);
    const row = {
      events: ev.length,
      modes: count(ev.map((r) => (r.mode === 'ab' ? `ab-${r.live ? 'live' : 'shadow'}` : r.mode))),
      would_act: share(ev.filter(wouldAct).length, ev.length),
      applied: share(ev.filter((r) => r.applied).length, ev.length),
      p50_ms: percentile(ms, 50),
      p95_ms: percentile(ms, 95),
      error_rate: share(failed, ev.length),
      errors,
      calls: fc.length,
      call_p50_ms: percentile(cms, 50),
      call_p95_ms: percentile(cms, 95),
      usd_per_call: fc.length ? round(fc.reduce((s, c) => s + (Number(c.usd) || 0), 0) / fc.length, 8) : null,
      spend_per_day: spend,
    };
    const timeout = timeouts[f] ?? null;
    const maxDay = Math.max(0, ...Object.values(spend));
    row.gate = {
      error_rate_ok: ev.length > 0 && row.error_rate <= GATE.maxErrorRate,
      p95_within_timeout: timeout == null ? null : row.p95_ms != null && row.p95_ms <= timeout,
      spend_under_cap: maxDay < dailyUsd,
    };
    row.gate.shadow_to_ab = row.gate.error_rate_ok && row.gate.p95_within_timeout !== false && row.gate.spend_under_cap;
    out[f] = row;
  }
  return out;
}

// `would` is feature-specific: an object with any truthy action, or a truthy scalar.
export function wouldAct(r) {
  const w = r.would;
  if (!w) return false;
  if (typeof w !== 'object') return true;
  if ('action' in w) return !!w.action && w.action !== 'none';
  return Object.values(w).some((v) => (Array.isArray(v) ? v.length : !!v));
}

function count(xs) {
  const o = {};
  for (const x of xs) o[x] = (o[x] || 0) + 1;
  return o;
}

async function main(argv) {
  const a = args(argv, { since: null, data: null, 'daily-usd': null });
  const dir = a.data || dataDir();
  const out = report(loadLogs(dir, a.since), a['daily-usd'] ? { dailyUsd: Number(a['daily-usd']) } : {});
  console.log(JSON.stringify({ data: dir, since: a.since, features: out }, null, 2));
}

if (isMain(import.meta.url)) await main(process.argv.slice(2));
