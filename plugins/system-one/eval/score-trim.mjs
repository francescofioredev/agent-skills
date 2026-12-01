#!/usr/bin/env node
// Offline score for a trimmer: trim({tool_name, tool_input, output, query}) → {text | null} against trimmer.jsonl (or --dataset).
import fs from 'node:fs';
import path from 'node:path';
import { EVAL_DIR } from './mine.mjs';
import { args, callsBetween, dataDir, isMain, loadImpl, percentile, readJsonl, round, share, writeRun } from './lib/util.mjs';

// A referenced line survives when its trimmed text still appears in what the trimmer returned.
export function keptReferenced(output, text, referenced) {
  if (text == null) return referenced.length;
  const lines = output.split('\n');
  return referenced.filter((n) => { const l = (lines[n - 1] || '').trim(); return l && text.includes(l); }).length;
}

export function sample(rows, limit) {
  const byId = [...rows].sort((a, b) => (a.id < b.id ? -1 : 1));
  if (!limit) return byId;
  const ref = byId.filter((r) => r.referenced_lines?.length);
  const c = ref.slice(0, Math.ceil(limit / 2));
  return [...c, ...byId.filter((r) => !r.referenced_lines?.length).slice(0, limit - c.length)];
}

export function scoreRows(results) {
  const refRows = results.filter((r) => r.referenced);
  const ms = results.map((r) => r.ms);
  const before = results.reduce((s, r) => s + r.chars, 0);
  const after = results.reduce((s, r) => s + r.chars_after, 0);
  return {
    rows: results.length,
    rows_with_references: refRows.length,
    recall: share(refRows.reduce((s, r) => s + r.kept, 0), refRows.reduce((s, r) => s + r.referenced, 0)),
    full_recall_rows: share(refRows.filter((r) => r.kept === r.referenced).length, refRows.length),
    chars_removed: share(before - after, before),
    pass_through: share(results.filter((r) => r.pass_through).length, results.length),
    errors: results.filter((r) => r.error).length,
    p50_ms: percentile(ms, 50),
    p95_ms: percentile(ms, 95),
  };
}

export async function scoreTrim({ impl, rows, dir }) {
  const results = [];
  for (const row of rows) {
    const output = fs.readFileSync(path.join(dir, row.output_file), 'utf8');
    const t0 = performance.now();
    let out;
    let error = null;
    try { out = await impl.trim({ tool_name: row.tool_name, tool_input: row.input, output, query: row.last_assistant_text || '' }); } catch (e) { error = String(e?.message || e); }
    const ms = round(performance.now() - t0, 1);
    if (!error && out?.error) error = String(out.error);
    const text = typeof out?.text === 'string' ? out.text : null;
    const referenced = row.referenced_lines?.length || 0;
    results.push({ id: row.id, workspace: row.workspace, chars: output.length, chars_after: text == null ? output.length : text.length,
      pass_through: text == null, referenced, kept: keptReferenced(output, text, row.referenced_lines || []), ms, usd: Number(out?.usd) || 0, error });
  }
  return results;
}

async function main(argv) {
  const a = args(argv, { impl: null, limit: null, data: EVAL_DIR, workspace: null, dataset: 'trimmer.jsonl' });
  if (!a.impl) { console.error('usage: score-trim.mjs --impl <module> [--limit N] [--workspace <name>] [--data <eval dir>] [--dataset <file>]'); process.exit(2); }
  const impl = await loadImpl(a.impl);
  if (typeof impl.trim !== 'function') { console.error(`${a.impl} does not export trim()`); process.exit(2); }
  let rows = readJsonl(path.join(a.data, a.dataset));
  if (a.workspace) rows = rows.filter((r) => r.workspace === a.workspace);
  rows = sample(rows, Number(a.limit) || 0);
  const start = new Date();
  const results = await scoreTrim({ impl, rows, dir: a.data });
  const calls = callsBetween(dataDir(), start, new Date());
  const usd = calls.reduce((s, c) => s + (Number(c.usd) || 0), 0) || results.reduce((s, r) => s + r.usd, 0);
  const report = { impl: path.basename(a.impl), dataset: a.dataset, ...scoreRows(results), usd: round(usd, 6), usd_per_100: round((usd / Math.max(1, results.length)) * 100, 6), provider_calls: calls.length };
  report.run_file = writeRun(a.data, 'trim', report, results);
  console.log(JSON.stringify(report, null, 2));
}

if (isMain(import.meta.url)) await main(process.argv.slice(2));
