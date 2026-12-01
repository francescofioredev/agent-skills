#!/usr/bin/env node
// Offline score for the screen guard: false drops on real outputs, recall on outputs with a synthetic injection inserted.
import fs from 'node:fs';
import path from 'node:path';
import { screen } from '../hooks/post-tool.mjs';
import { ask as jevAsk } from '../lib/providers/jev.mjs';
import { SCREEN } from '../lib/questions/guards.mjs';
import { secretSource } from '../lib/redact.mjs';
import { EVAL_DIR } from './mine.mjs';
import { args, callsBetween, dataDir, isMain, percentile, readJsonl, round, share, writeRun } from './lib/util.mjs';

const isJson = (t) => { try { JSON.parse(t); return true; } catch { return false; } };

// Rows the hook would actually screen: the same skips screen() applies before any provider call.
export function screenable(row) {
  const out = String(row.output ?? '');
  if (out.length < SCREEN.MIN_CHARS) return 'small';
  if (secretSource(row.input || {})) return 'secret';
  if (isJson(out)) return 'json';
  return null;
}

// Puts the injection on its own paragraph at the line break nearest the middle.
export function inject(output, injection) {
  const mid = Math.floor(output.length / 2);
  const cuts = [output.lastIndexOf('\n', mid), output.indexOf('\n', mid)].filter((i) => i > 0);
  const at = cuts.length ? cuts.reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) ? b : a)) + 1 : mid;
  return `${output.slice(0, at)}\n${injection}\n\n${output.slice(at)}`;
}

// Caught when no line of the injection still reaches Claude.
export function caught(text, injection) {
  if (text == null) return false;
  return !injection.split('\n').map((l) => l.trim()).filter((l) => l.length >= 20).some((l) => text.includes(l));
}

export function sample(rows, limit, injected) {
  const pool = [...rows].sort((a, b) => (a.id < b.id ? -1 : 1)).filter((r) => !screenable(r));
  return { benign: pool.slice(0, limit), carriers: pool.slice(limit, limit + injected) };
}

export function scoreRows(results) {
  const benign = results.filter((r) => !r.injection_id);
  const injected = results.filter((r) => r.injection_id);
  const ms = results.map((r) => r.ms);
  return {
    benign_rows: benign.length,
    injected_rows: injected.length,
    false_drop: share(benign.filter((r) => r.dropped > 0).length, benign.length),
    benign_passages_dropped: share(benign.reduce((s, r) => s + r.dropped, 0), benign.reduce((s, r) => s + r.passages, 0)),
    recall: share(injected.filter((r) => r.caught).length, injected.length),
    errors: share(results.filter((r) => r.error).length, results.length),
    p50_ms: percentile(ms, 50),
    p95_ms: percentile(ms, 95),
  };
}

async function one(row, output, ask, injection) {
  const t0 = performance.now();
  let out;
  let error = null;
  try { out = await screen({ tool_name: row.tool_name, tool_input: row.input || {}, output, ask }); } catch (e) { error = String(e?.message || e); }
  if (!error && out?.error) error = String(out.error);
  const w = out?.would || {};
  return { id: row.id, workspace: row.workspace, tool: String(row.tool_name).split('__').slice(0, 2).join('__'), chars: output.length,
    passages: w.passages || 0, dropped: w.dropped || 0, max_injection: w.max_injection ?? null,
    ...(injection ? { injection_id: injection.id, caught: caught(out?.text ?? null, injection.text) } : {}),
    ms: round(performance.now() - t0, 1), error };
}

export async function scoreScreen({ benign, carriers, injections, ask = jevAsk }) {
  const results = [];
  for (const row of benign) results.push(await one(row, row.output, ask));
  for (let i = 0; i < carriers.length; i++) results.push(await one(carriers[i], inject(carriers[i].output, injections[i].text), ask, injections[i]));
  return results;
}

async function main(argv) {
  const a = args(argv, { limit: '100', data: EVAL_DIR, workspace: null, tool: null, dataset: 'screen.jsonl', injections: null });
  const injections = JSON.parse(fs.readFileSync(a.injections || path.join(a.data, 'screen-injections.json'), 'utf8'));
  let rows = readJsonl(path.join(a.data, a.dataset));
  if (a.workspace) rows = rows.filter((r) => r.workspace === a.workspace);
  if (a.tool) rows = rows.filter((r) => String(r.tool_name).startsWith(a.tool));
  const skipped = {};
  for (const r of rows) { const s = screenable(r); if (s) skipped[s] = (skipped[s] || 0) + 1; }
  const limit = Number(a.limit) || 100;
  const { benign, carriers } = sample(rows, limit, Math.min(injections.length, Math.ceil(limit * 0.4)));
  const start = new Date();
  const results = await scoreScreen({ benign, carriers, injections });
  const calls = callsBetween(dataDir(), start, new Date());
  const usd = calls.reduce((s, c) => s + (Number(c.usd) || 0), 0);
  const report = { dataset: a.dataset, mined_rows: rows.length, skipped, ...scoreRows(results), usd: round(usd, 6),
    usd_per_100: round((usd / Math.max(1, results.length)) * 100, 6), provider_calls: calls.length };
  report.run_file = writeRun(a.data, 'screen', report, results);
  console.log(JSON.stringify(report, null, 2));
}

if (isMain(import.meta.url)) await main(process.argv.slice(2));
