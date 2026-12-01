import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { abBucket } from '../../lib/config.mjs';
import { CORRECTION_THRESHOLD } from '../../eval/cost-per-task.mjs';
import { scanSession } from '../../eval/impact/metrics.mjs';
import { abReport, aggregate, armOf, diffCI, label, markdown, verdict } from '../../eval/impact/report.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(HERE, '../fixtures/impact');

const m = (value) => ({ value, lo: null, hi: null });
const arm = (known, cps, sr) => ({ known, cost_per_success: m(cps), success_rate: m(sr) });

test('verdict needs enough tasks, a lower cost per success and no drop in success', () => {
  assert.equal(verdict(arm(5, 1, 0.9), arm(200, 2, 0.9), 100), 'not enough tasks');
  assert.equal(verdict(arm(150, 1, 0.9), arm(150, 2, 0.9), 100), 'go-live');
  assert.equal(verdict(arm(150, 1, 0.8), arm(150, 2, 0.9), 100), 'hold');
  assert.equal(verdict(arm(150, 3, 0.95), arm(150, 2, 0.9), 100), 'hold');
});

test('armOf prefers the logged arm and falls back to the hook hash', () => {
  assert.deepEqual(armOf('router', 's1', { router: { s1: 'shadow' } }), { arm: 'shadow', source: 'log' });
  const h = armOf('router', 's2', {});
  assert.equal(h.source, 'hash');
  assert.equal(h.arm, abBucket('router', 's2') ? 'live' : 'shadow');
});

test('label marks a task failed when the next prompt is a correction', async () => {
  const tasks = [
    { next_id: 'n1', next_prompt: 'no, wrong file' },
    { next_id: 'n2', next_prompt: 'thanks, next' },
    { next_id: null, next_prompt: null },
  ];
  const classifier = { classify: async (t) => ({ correction: /^no/.test(t) ? 0.9 : 0.05 }) };
  const cache = {};
  const r = await label(tasks, classifier, { cache, threshold: CORRECTION_THRESHOLD });
  assert.equal(r.classified, 2);
  assert.deepEqual(tasks.map((t) => t.success), [false, true, null]);
  let calls = 0;
  await label(tasks, { classify: async () => { calls++; return {}; } }, { cache });
  assert.equal(calls, 0);
});

const sessionRows = (n, prefix) => Array.from({ length: n }, (_, i) => ({ session: `${prefix}${i}`, workspace: 'w', peak_context: 1000 + i, compactions: i % 2, compactions_auto: 0 }));
const taskRows = (sessions, usd, success) => sessions.map((s) => ({ session: s.session, usd, turns: 3, subagents: 0, usd_sub: 0, success }));

test('diffCI is live minus shadow with a bracketing interval', () => {
  const live = sessionRows(10, 'l');
  const shadow = sessionRows(10, 's');
  const tasks = [...taskRows(live, 1, true), ...taskRows(shadow, 2, true)];
  const logged = { trim: Object.fromEntries([...live.map((s) => [s.session, 'live']), ...shadow.map((s) => [s.session, 'shadow'])]) };
  const ab = abReport({ sessions: [...live, ...shadow], tasks }, ['trim'], { logged, boot: 200, seed: 3, minTasks: 5 });
  assert.deepEqual(ab.trim.sources, { log: 20, hash: 0 });
  assert.equal(ab.trim.diff.cost_per_success.value, -1);
  assert.equal(ab.trim.verdict, 'go-live');
  const d = diffCI([], [], { B: 10 });
  assert.equal(d.cost_per_success.value, null);
});

test('aggregate and markdown run on a scanned session', async () => {
  const s = await scanSession({ file: path.join(FIX, 'session-a.jsonl'), session: 'a', workspace: 'workspace A', subagents: [] });
  s.tasks[0].success = true;
  s.tasks[1].success = null;
  const agg = aggregate({ sessions: [s.session], tasks: s.tasks, calls: s.calls }, { boot: 50, seed: 1 });
  assert.equal(agg.overall.tasks, 2);
  assert.equal(agg.overall.known, 1);
  assert.equal(agg.overall.success_rate.value, 1);
  assert.ok(agg.workspaces['workspace A']);
  assert.equal(agg.tools.find_in.calls, 1);
  const md = markdown(agg);
  assert.match(md, /workspace A/);
  assert.doesNotMatch(md, /undefined|NaN/);
});
