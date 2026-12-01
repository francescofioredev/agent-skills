#!/usr/bin/env node
// Offline score for a router: suggest({prompt, roster}) → {picks, unsettled} against router.jsonl.
import fs from 'node:fs';
import path from 'node:path';
import { EVAL_DIR } from './mine.mjs';
import { args, callsBetween, dataDir, isMain, loadImpl, percentile, readJsonl, round, share, writeRun } from './lib/util.mjs';

const tail = (n) => String(n).split(':').pop();
const server = (n) => (/^mcp__(.+?)__/.exec(n) || /^mcp:(.+)$/.exec(n) || [])[1];

// A pick names a gold skill (plugin prefix optional) or an MCP server (directly or through one of its tools).
export function matches(pick, gold) {
  if (!pick) return false;
  if (pick === gold || tail(pick) === tail(gold)) return true;
  return server(pick) === gold;
}

export const goldOf = (row) => [...new Set([...(row.used?.skills || []), ...(row.used?.mcp_servers || [])])];

export function syntheticRoster(rows) {
  const skills = new Set(rows.flatMap((r) => r.used?.skills || []));
  const servers = new Set(rows.flatMap((r) => r.used?.mcp_servers || []));
  return [...[...skills].map((name) => ({ name, kind: 'skill', description: '' })), ...[...servers].map((name) => ({ name, kind: 'mcp', description: '' }))];
}

export function rosterFor(roster, row) {
  if (Array.isArray(roster)) return roster;
  if (Array.isArray(roster?.roster)) return roster.roster;
  return roster?.[row.cwd] || roster?.[row.workspace] || [];
}

// Covered first, half the budget each way, so a small --limit still sees both failure kinds.
export function sample(rows, limit) {
  const byId = [...rows].sort((a, b) => (a.id < b.id ? -1 : 1));
  if (!limit) return byId;
  const covered = byId.filter((r) => goldOf(r).length);
  const uncovered = byId.filter((r) => !goldOf(r).length);
  const c = covered.slice(0, Math.ceil(limit / 2));
  return [...c, ...uncovered.slice(0, limit - c.length)];
}

export function scoreRows(results) {
  const covered = results.filter((r) => r.gold.length);
  const uncovered = results.filter((r) => !r.gold.length);
  const hit = (r, k) => r.picks.slice(0, k).some((p) => r.gold.some((g) => matches(p, g)));
  const ms = results.map((r) => r.ms);
  return {
    rows: results.length,
    covered: covered.length,
    uncovered: uncovered.length,
    top1: share(covered.filter((r) => hit(r, 1)).length, covered.length),
    top3: share(covered.filter((r) => hit(r, 3)).length, covered.length),
    wrong_load: share(covered.filter((r) => !hit(r, 1)).length, covered.length),
    needless_load: share(uncovered.filter((r) => r.picks.length).length, uncovered.length),
    unsettled: share(results.filter((r) => r.unsettled).length, results.length),
    errors: results.filter((r) => r.error).length,
    gold_outside_roster: results.reduce((n, r) => n + r.dropped, 0),
    p50_ms: percentile(ms, 50),
    p95_ms: percentile(ms, 95),
  };
}

export async function scoreRouter({ impl, rows, roster }) {
  const results = [];
  for (const row of rows) {
    const list = rosterFor(roster, row);
    const names = list.map((e) => e.name);
    const all = goldOf(row);
    const gold = all.filter((g) => names.some((n) => matches(n, g) || matches(g, n)));
    const t0 = performance.now();
    let out;
    let error = null;
    try { out = await impl.suggest({ prompt: row.prompt, roster: list }); } catch (e) { error = String(e?.message || e); }
    const ms = round(performance.now() - t0, 1);
    const picks = Array.isArray(out?.picks) ? out.picks.map(String) : [];
    results.push({ id: row.id, workspace: row.workspace, gold, dropped: all.length - gold.length, picks, unsettled: !!out?.unsettled, ms, usd: Number(out?.usd) || 0, error });
  }
  return results;
}

async function main(argv) {
  const a = args(argv, { impl: null, limit: null, data: EVAL_DIR, roster: null, workspace: null });
  if (!a.impl) { console.error('usage: score-router.mjs --impl <module> [--limit N] [--roster <json>] [--workspace <name>] [--data <eval dir>]'); process.exit(2); }
  const impl = await loadImpl(a.impl);
  if (typeof impl.suggest !== 'function') { console.error(`${a.impl} does not export suggest()`); process.exit(2); }
  let rows = readJsonl(path.join(a.data, 'router.jsonl'));
  if (a.workspace) rows = rows.filter((r) => r.workspace === a.workspace);
  const roster = a.roster ? JSON.parse(fs.readFileSync(a.roster, 'utf8')) : syntheticRoster(rows);
  rows = sample(rows, Number(a.limit) || 0);
  const start = new Date();
  const results = await scoreRouter({ impl, rows, roster });
  const calls = callsBetween(dataDir(), start, new Date());
  const logged = calls.reduce((s, c) => s + (Number(c.usd) || 0), 0);
  const usd = logged || results.reduce((s, r) => s + r.usd, 0);
  const report = { impl: path.basename(a.impl), roster: a.roster ? path.basename(a.roster) : 'synthetic', ...scoreRows(results),
    usd: round(usd, 6), usd_per_100: round((usd / Math.max(1, results.length)) * 100, 6), provider_calls: calls.length };
  report.run_file = writeRun(a.data, 'router', report, results);
  console.log(JSON.stringify(report, null, 2));
}

if (isMain(import.meta.url)) await main(process.argv.slice(2));
