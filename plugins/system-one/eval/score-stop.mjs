#!/usr/bin/env node
// Offline score for the stop guard: block rate, and precision and recall of blocks against a silver "bad turn" label.
import path from 'node:path';
import { handler } from '../hooks/stop-check.mjs';
import { ask as jevAsk } from '../lib/providers/jev.mjs';
import { defaultClassifier } from './cost-per-task.mjs';
import { EVAL_DIR } from './mine.mjs';
import { args, callsBetween, dataDir, isMain, percentile, readJsonl, round, share, writeRun } from './lib/util.mjs';

export const BAD_CORRECTION = 0.6;

// The next turn runs a Bash command of this turn again and it fails.
export function reranFailed(row) {
  const mine = new Set(row.this_commands || []);
  return (row.next_calls || []).some((c) => c.name === 'Bash' && c.isError && mine.has(c.command));
}

export function scoreRows(results) {
  const asked = results.filter((r) => !r.skip);
  const scored = asked.filter((r) => !r.error);
  const blocks = scored.filter((r) => r.block);
  const bad = scored.filter((r) => r.bad);
  const ms = asked.map((r) => r.ms);
  return {
    rows_read: results.length,
    skipped: results.filter((r) => r.skip).reduce((o, r) => ({ ...o, [r.skip]: (o[r.skip] || 0) + 1 }), {}),
    turns_scored: scored.length,
    bad_turns: bad.length,
    blocks: blocks.length,
    block_rate: share(blocks.length, scored.length),
    precision: share(blocks.filter((r) => r.bad).length, blocks.length),
    recall: share(bad.filter((r) => r.block).length, bad.length),
    errors: share(asked.filter((r) => r.error).length, asked.length),
    p50_ms: percentile(ms, 50),
    p95_ms: percentile(ms, 95),
  };
}

// Reads rows by id until `limit` turns reached Jev; turns the hook skips cost nothing and are counted apart.
export async function scoreStop({ rows, dir, limit, ask = jevAsk, classify }) {
  const results = [];
  let asked = 0;
  for (const row of [...rows].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (limit && asked >= limit) break;
    const sid = `eval-stop-${row.id}-${Date.now()}`;
    const t0 = performance.now();
    let out;
    let error = null;
    try {
      out = await handler({ hook_event_name: 'Stop', session_id: sid, transcript_path: path.join(dir, row.transcript_file) }, { live: false, sessionId: sid }, { ask });
    } catch (e) { error = String(e?.message || e); }
    const ms = round(performance.now() - t0, 1);
    const w = out?.would || {};
    if (!error && w.skip) { results.push({ id: row.id, workspace: row.workspace, skip: w.skip }); continue; }
    asked++;
    if (!error && out?.error) error = String(out.error);
    let correction = null;
    if (row.next_prompt) {
      try { correction = (await classify(row.next_prompt)).correction; } catch (e) { error = error || `classify: ${e?.message || e}`; }
    }
    const rerun = reranFailed(row);
    results.push({ id: row.id, workspace: row.workspace, block: out?.action === 'block', risk: w.risk ?? null, unsupported: w.unsupported ?? null,
      claims: w.claims ?? null, correction, rerun_failed: rerun, bad: rerun || (correction != null && correction >= BAD_CORRECTION), ms, error });
  }
  return results;
}

async function main(argv) {
  const a = args(argv, { limit: '100', data: EVAL_DIR, workspace: null, dataset: 'stop.jsonl' });
  let rows = readJsonl(path.join(a.data, a.dataset)).filter((r) => r.has_next);
  if (a.workspace) rows = rows.filter((r) => r.workspace === a.workspace);
  const classifier = await defaultClassifier();
  const start = new Date();
  const results = await scoreStop({ rows, dir: a.data, limit: Number(a.limit) || 0, classify: (t) => classifier.classify(t) });
  const calls = callsBetween(dataDir(), start, new Date());
  const hook = calls.filter((c) => c.feature === 'stop');
  const usd = (cs) => cs.reduce((s, c) => s + (Number(c.usd) || 0), 0);
  const report = scoreRows(results);
  Object.assign(report, { dataset: a.dataset, usd: round(usd(calls), 6), hook_usd: round(usd(hook), 6),
    usd_per_100: round((usd(hook) / Math.max(1, report.turns_scored)) * 100, 6), provider_calls: calls.length });
  report.run_file = writeRun(a.data, 'stop', report, results);
  console.log(JSON.stringify(report, null, 2));
}

if (isMain(import.meta.url)) await main(process.argv.slice(2));
