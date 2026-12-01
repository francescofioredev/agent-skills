import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  attachSpend, bootstrap, counterfactualTokens, imageSize, imageTokens, mulberry32,
  pointEstimates, scanSession, sessionStats, summarize, toolName, toolSummary,
} from '../../eval/impact/metrics.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(HERE, '../fixtures/impact');
const BENCH = path.join(HERE, '../../eval/impact/bench/fixtures');
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

const sessionA = (seen = new Set()) => scanSession({
  file: path.join(FIX, 'session-a.jsonl'), session: 'a', workspace: 'w',
  subagents: [{ file: path.join(FIX, 'session-a/subagents/agent-x.jsonl') }],
}, { seen });

test('scanSession splits tasks at real prompts and prices deduped messages', async () => {
  const { session, tasks } = await sessionA();
  assert.equal(tasks.length, 2);
  const [t1, t2] = tasks;
  assert.equal(t1.turns, 2);
  assert.equal(t1.tool_uses, 3);
  assert.equal(t1.mcp_calls, 1);
  assert.equal(t1.subagents, 1);
  close(t1.usd_main, 0.00285);
  close(t1.usd_sub, 0.000225);
  close(t1.usd, 0.003075);
  assert.equal(t1.next_id, 'p2');
  assert.equal(t2.turns, 1);
  close(t2.usd, 0.003225);
  assert.equal(session.tasks, 2);
  assert.equal(session.peak_context, 5400);
  assert.equal(session.compactions, 1);
  assert.equal(session.compactions_auto, 1);
});

test('scanSession records the plugin call with its result size and timing', async () => {
  const { calls } = await sessionA();
  assert.equal(calls.length, 1);
  const [c] = calls;
  assert.equal(c.short, 'find_in');
  assert.equal(c.result_tokens, 10);
  assert.equal(c.ms, 3000);
  assert.equal(c.counterfactual_tokens, null);
  assert.equal(c.kept_out_tokens, null);
});

test('scanSession skips what a shared seen set already counted', async () => {
  const seen = new Set();
  await sessionA(seen);
  const again = await sessionA(seen);
  assert.equal(again.tasks.length, 0);
});

test('toolName keeps only system-one tools', () => {
  assert.equal(toolName('mcp__plugin_system-one_system-one__extract'), 'extract');
  assert.equal(toolName('mcp__other__extract'), null);
  assert.equal(toolName('Read'), null);
});

test('imageTokens scales to the long edge and caps', () => {
  const png = path.join(BENCH, 'landing-ref.png');
  const s = imageSize(png);
  assert.ok(s.w > 0 && s.h > 0);
  const k = Math.min(1, 1568 / Math.max(s.w, s.h));
  assert.equal(imageTokens(png), Math.min(1600, Math.round((s.w * k * s.h * k) / 750)));
  assert.equal(imageTokens(path.join(BENCH, 'missing.png')), null);
});

test('counterfactualTokens reads file sizes and returns null when unknown', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'impact-'));
  try {
    fs.writeFileSync(path.join(dir, 'a.log'), 'x'.repeat(400));
    assert.equal(counterfactualTokens('find_in', { path: 'a.log' }, dir), 100);
    assert.equal(counterfactualTokens('find_in', { text: 'inline', path: 'a.log' }, dir), 0);
    assert.equal(counterfactualTokens('find_in', { path: 'nope.log' }, dir), null);
    assert.equal(counterfactualTokens('rerank', {}, dir), 0);
    assert.equal(counterfactualTokens('forecast', {}, dir), 0);
    assert.equal(counterfactualTokens('forecast', { samples_path: 'a.log' }, dir), 100);
    const img = imageTokens(path.join(BENCH, 'landing-ref.png'));
    assert.equal(counterfactualTokens('compare_screens', { reference: path.join(BENCH, 'landing-ref.png'), built: path.join(BENCH, 'landing-nav.png') }, dir), img + imageTokens(path.join(BENCH, 'landing-nav.png')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('attachSpend sums provider rows of the same feature inside the call window', () => {
  const ts = Date.parse('2026-03-01T10:00:00Z');
  const calls = [{ short: 'find_in', ts, ms: 3000 }, { short: null, ts, ms: 1 }];
  const rows = [
    { feature: 'find_in', ts: '2026-03-01T09:59:59.500Z', usd: 0.001 },
    { feature: 'find_in', ts: '2026-03-01T10:00:04.000Z', usd: 0.002 },
    { feature: 'find_in', ts: '2026-03-01T10:00:06.000Z', usd: 0.5 },
    { feature: 'extract', ts: '2026-03-01T10:00:01.000Z', usd: 0.5 },
  ];
  attachSpend(calls, rows);
  assert.equal(calls[0].provider_calls, 2);
  close(calls[0].usd, 0.003);
  assert.equal(calls[1].usd, undefined);
});

test('toolSummary separates system-one tools from other MCP servers', () => {
  const out = toolSummary([
    { short: 'find_in', server: 's1', tool: 't', ms: 10, result_tokens: 5, counterfactual_tokens: 100, kept_out_tokens: 95, usd: 0.001, provider_calls: 1 },
    { short: 'find_in', server: 's1', tool: 't', ms: 30, result_tokens: 5, counterfactual_tokens: null, kept_out_tokens: null, is_error: true },
    { short: null, server: 'other', tool: 'mcp__other__x', ms: null, result_tokens: 7 },
  ]);
  assert.equal(out.find_in.calls, 2);
  assert.equal(out.find_in.errors, 1);
  assert.equal(out.find_in.kept_out_tokens, 95);
  assert.equal(out.find_in.unknown_counterfactual, 1);
  assert.equal(out.find_in.system_one, true);
  assert.equal(out.other.system_one, false);
  assert.equal(out.other.ms_p50, null);
});

const stat = (tasks, known, successes, usd) => ({ tasks, known, successes, usd_known: usd, usd, turns: tasks * 2, subagents: 0, usd_sub: 0, peak: 1000, compactions: 1, compactions_auto: 0 });

test('pointEstimates are ratios of summed session stats', () => {
  const e = pointEstimates([stat(2, 2, 1, 4), stat(3, 2, 2, 6)]);
  assert.equal(e.tasks, 5);
  assert.equal(e.usd_per_task, 2);
  assert.equal(e.cost_per_success, 10 / 3);
  assert.equal(e.success_rate, 0.75);
  assert.equal(e.compactions, 1);
});

test('sessionStats leaves unlabelled tasks out of the known counts', () => {
  const s = sessionStats({ peak_context: 9, compactions: 0, compactions_auto: 0 }, [
    { success: true, usd: 1, turns: 1, subagents: 0, usd_sub: 0 },
    { success: null, usd: 2, turns: 1, subagents: 1, usd_sub: 0.5 },
  ]);
  assert.deepEqual([s.tasks, s.known, s.successes, s.usd_known, s.usd], [2, 1, 1, 1, 3]);
});

test('bootstrap is deterministic per seed and brackets the point estimate', () => {
  const stats = Array.from({ length: 12 }, (_, i) => stat(1 + (i % 3), 1 + (i % 3), i % 2, 1 + i));
  const a = bootstrap(stats, { B: 300, seed: 7 });
  assert.deepEqual(a, bootstrap(stats, { B: 300, seed: 7 }));
  assert.notDeepEqual(a, bootstrap(stats, { B: 300, seed: 8 }));
  const s = summarize(stats, { B: 300, seed: 7 });
  assert.ok(s.usd_per_task.lo <= s.usd_per_task.value && s.usd_per_task.value <= s.usd_per_task.hi);
  assert.equal(s.peak_context.p50, 1000);
  assert.deepEqual(bootstrap([], { B: 10 }).usd_per_task, [null, null]);
});

test('mulberry32 repeats for a seed', () => {
  const a = mulberry32(3);
  const b = mulberry32(3);
  for (let i = 0; i < 5; i++) assert.equal(a(), b());
});
