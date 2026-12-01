#!/usr/bin/env node
// Offline score for the compact guard: recall of items used after compaction, and note size against keeping every candidate.
import path from 'node:path';
import { candidates, handler, renderNote } from '../hooks/compact.mjs';
import { readTail } from '../lib/guards/transcript.mjs';
import { ask as jevAsk } from '../lib/providers/jev.mjs';
import { COMPACT } from '../lib/questions/guards.mjs';
import { EVAL_DIR } from './mine.mjs';
import { args, callsBetween, dataDir, isMain, percentile, readJsonl, round, share, writeRun } from './lib/util.mjs';

const TAIL = 2 * 1024 * 1024;
// Post-call inputs are mined as JSON text, so needles are matched JSON-escaped.
const esc = (s) => JSON.stringify(s).slice(1, -1);

// A file is used when a later tool input names it (loose: by basename); a failed command when a later Bash call runs it again.
export function used(item, postCalls, { loose = false } = {}) {
  if (item.kind === 'file') return postCalls.some((c) => c.input.includes(esc(loose ? path.basename(item.text) : item.text)));
  if (item.kind === 'failed') {
    const cmd = item.text.split(' → ')[0].replace(/…$/, '').trim().slice(0, 120);
    return !!cmd && postCalls.some((c) => c.name === 'Bash' && c.input.includes(esc(cmd)));
  }
  return false;
}

export function scoreRows(results) {
  const rows = results.filter((r) => r.candidates > 0);
  const scored = rows.filter((r) => !r.error);
  const usedN = scored.reduce((s, r) => s + r.used, 0);
  const looseN = scored.reduce((s, r) => s + (r.used_loose ?? 0), 0);
  const mean = (k) => (scored.length ? round(scored.reduce((s, r) => s + r[k], 0) / scored.length, 1) : 0);
  const note = mean('note_chars');
  const all = mean('keep_all_chars');
  return {
    compactions: results.length,
    with_candidates: rows.length,
    candidates: scored.reduce((s, r) => s + r.candidates, 0),
    kept: scored.reduce((s, r) => s + r.kept, 0),
    used_items: usedN,
    recall: share(scored.reduce((s, r) => s + r.used_kept, 0), usedN),
    used_items_loose: looseN,
    recall_loose: share(scored.reduce((s, r) => s + (r.used_loose_kept ?? 0), 0), looseN),
    mean_note_chars: note,
    mean_keep_all_chars: all,
    note_ratio: all ? round(note / all, 4) : 0,
    errors: share(rows.filter((r) => r.error).length, rows.length),
    p50_ms: percentile(rows.map((r) => r.ms), 50),
    p95_ms: percentile(rows.map((r) => r.ms), 95),
  };
}

export async function scoreCompact({ rows, dir, ask = jevAsk }) {
  const results = [];
  for (const row of [...rows].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const file = path.join(dir, row.transcript_file);
    const { todos, optional } = candidates(readTail(file, TAIL));
    let answers = null;
    const capture = async (q) => { const r = await ask(q); answers = r?.ok ? r.answers : null; return r; };
    const sid = `eval-compact-${row.id}-${Date.now()}`;
    const t0 = performance.now();
    let out;
    let error = null;
    try { out = await handler({ hook_event_name: 'PreCompact', session_id: sid, transcript_path: file }, { live: false, sessionId: sid }, { ask: capture }); } catch (e) { error = String(e?.message || e); }
    const ms = round(performance.now() - t0, 1);
    const w = out?.would || {};
    if (!error && w.jev_error) error = w.jev_error;
    const keep = optional.map((_, i) => !answers || Number(answers[`item_${i}`]?.noul) >= COMPACT.KEEP_AT);
    const use = optional.map((it) => used(it, row.post_calls || []));
    const loose = optional.map((it) => used(it, row.post_calls || [], { loose: true }));
    results.push({ id: row.id, workspace: row.workspace, candidates: optional.length, kept: keep.filter(Boolean).length,
      used: use.filter(Boolean).length, used_kept: use.filter((u, i) => u && keep[i]).length,
      used_loose: loose.filter(Boolean).length, used_loose_kept: loose.filter((u, i) => u && keep[i]).length,
      note_chars: w.note_chars ?? 0, keep_all_chars: renderNote(todos, optional).length, ms, error });
  }
  return results;
}

async function main(argv) {
  const a = args(argv, { data: EVAL_DIR, workspace: null, dataset: 'compact.jsonl', limit: '0' });
  let rows = readJsonl(path.join(a.data, a.dataset));
  if (a.workspace) rows = rows.filter((r) => r.workspace === a.workspace);
  if (Number(a.limit)) rows = rows.slice(0, Number(a.limit));
  const start = new Date();
  const results = await scoreCompact({ rows, dir: a.data });
  const calls = callsBetween(dataDir(), start, new Date());
  const usd = calls.reduce((s, c) => s + (Number(c.usd) || 0), 0);
  const report = scoreRows(results);
  Object.assign(report, { dataset: a.dataset, usd: round(usd, 6), usd_per_100: round((usd / Math.max(1, report.with_candidates)) * 100, 6), provider_calls: calls.length });
  report.run_file = writeRun(a.data, 'compact', report, results);
  console.log(JSON.stringify(report, null, 2));
}

if (isMain(import.meta.url)) await main(process.argv.slice(2));
