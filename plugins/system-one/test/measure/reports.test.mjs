import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { costOf, priceKey } from '../../eval/lib/prices.mjs';
import { errorKind, loadLogs, report as shadowReport, wouldAct } from '../../eval/shadow-report.mjs';
import * as cpt from '../../eval/cost-per-task.mjs';
import { ask } from '../../eval/lib/jev.mjs';

const ts = (m) => new Date(Date.UTC(2026, 10, 1, 10, m)).toISOString();
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'measure-'));

function withEnv(env, fn) {
  const old = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  for (const [k, v] of Object.entries(env)) if (v == null) delete process.env[k]; else process.env[k] = v;
  return Promise.resolve(fn()).finally(() => { for (const [k, v] of Object.entries(old)) if (v == null) delete process.env[k]; else process.env[k] = v; });
}

test('priceKey strips context and date suffixes; costOf prices known and unknown models', () => {
  assert.equal(priceKey('claude-opus-5-5[1m]'), 'claude-opus-5-5');
  assert.equal(priceKey('claude-haiku-4-5-20251001'), 'claude-haiku-4-5');
  const known = costOf('claude-opus-5-5', { input_tokens: 1e6, output_tokens: 0 });
  assert.equal(known.price_unknown, false);
  assert.ok(known.usd > 0);
  assert.equal(costOf('mystery-model', { input_tokens: 1e6 }).price_unknown, true);
});

test('shadow report gates on error rate, p95 and spend, ignoring budget stops', () => {
  const shadow = [
    ...Array.from({ length: 98 }, (_, i) => ({ ts: ts(i % 50), feature: 'router', mode: 'shadow', ms: 100, would: { load: ['pdf'] } })),
    { ts: ts(1), feature: 'router', mode: 'shadow', ms: 300, error: 'jev timeout: 4000 ms' },
    { ts: ts(2), feature: 'router', mode: 'shadow', ms: 1, error: 'budget' },
  ];
  const calls = [{ ts: ts(1), feature: 'router', ms: 90, usd: 0.01 }];
  const r = shadowReport({ shadow, calls }, { dailyUsd: 1 }).router;
  assert.equal(r.error_rate, 0.01);
  assert.deepEqual(r.errors, { 'jev timeout': 1, budget: 1 });
  assert.equal(r.gate.shadow_to_ab, true);
  const slow = shadowReport({ shadow: shadow.map((s) => ({ ...s, ms: 9000 })), calls }, { dailyUsd: 1 }).router;
  assert.equal(slow.gate.p95_within_timeout, false);
  assert.equal(shadowReport({ shadow, calls }, { dailyUsd: 0.005 }).router.gate.spend_under_cap, false);
});

test('errorKind and wouldAct read feature-specific fields', () => {
  assert.equal(errorKind('jev 429: slow down'), 'jev 429');
  assert.equal(wouldAct({ would: { action: 'none' } }), false);
  assert.equal(wouldAct({ would: { load: [] } }), false);
  assert.equal(wouldAct({ would: { load: ['x'] } }), true);
  assert.equal(wouldAct({ would: true }), true);
});

test('loadLogs reads shadow and calls files since a date', () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'shadow'));
  fs.writeFileSync(path.join(dir, 'shadow', 'router.jsonl'), `${JSON.stringify({ ts: '2026-10-01T00:00:00Z', feature: 'router' })}\n${JSON.stringify({ ts: ts(0), feature: 'router' })}\n`);
  fs.writeFileSync(path.join(dir, 'calls-2026-11-01.jsonl'), `${JSON.stringify({ ts: ts(0), feature: 'router', usd: 0.1 })}\n`);
  const l = loadLogs(dir, '2026-11-01');
  assert.equal(l.shadow.length, 1);
  assert.equal(l.calls.length, 1);
  fs.rmSync(dir, { recursive: true });
});

const user = (m, text) => ({ type: 'user', timestamp: ts(m), message: { content: text } });
const asst = (m, id, usage) => ({ type: 'assistant', timestamp: ts(m), message: { id, model: 'claude-opus-5-5', usage } });

test('assistantMessages dedupes by message id and keeps the max usage', () => {
  const msgs = cpt.assistantMessages([asst(1, 'a', { input_tokens: 10, output_tokens: 1 }), asst(1, 'a', { input_tokens: 10, output_tokens: 50 }), asst(2, 'b', { input_tokens: 5 })]);
  assert.equal(msgs.length, 2);
  assert.equal(msgs[0].usage.output_tokens, 50);
});

test('splitTasks cuts at real prompts and carries the next prompt; subagent cost lands in its span', () => {
  const entries = [user(0, 'build it'), asst(1, 'a', { input_tokens: 1e6 }), { type: 'user', timestamp: ts(2), message: { content: [{ type: 'tool_result', content: 'ok' }] } }, user(5, 'that is wrong, fix it'), asst(6, 'b', { input_tokens: 1e6 })];
  const tasks = cpt.splitTasks(entries, 's1');
  assert.equal(tasks.length, 2);
  assert.equal(tasks[0].next_prompt, 'that is wrong, fix it');
  assert.equal(tasks[1].next_prompt, null);
  const before = tasks[0].usd;
  cpt.addSubagentCost(tasks, [{ ts: ts(3), usd: 0.5 }, { ts: ts(7), usd: 0.25 }]);
  assert.equal(tasks[0].usd, before + 0.5);
  assert.equal(tasks[1].subagent_messages, 1);
});

test('classifyTasks marks corrections as failures and leaves the last task unknown', async () => {
  const tasks = [{ next_prompt: 'redo it' }, { next_prompt: 'next thing' }, { next_prompt: null }, { next_prompt: 'boom' }];
  const classifier = { async classify(t) { if (t === 'boom') throw new Error('jev 500: down'); return { correction: t === 'redo it' ? 0.9 : 0.1 }; } };
  await cpt.classifyTasks(tasks, classifier);
  assert.deepEqual(tasks.map((t) => t.success), [false, true, null, null]);
  assert.equal(tasks[3].error, 'jev 500: down');
});

test('armsBySession and the ab → live gate', () => {
  const arms = cpt.armsBySession([
    { session_id: 'L', feature: 'trim', mode: 'ab', live: true },
    { session_id: 'S', feature: 'trim', mode: 'ab', live: false },
    { session_id: 'O', feature: 'trim', mode: 'shadow' },
  ]);
  assert.deepEqual(arms.trim, { L: 'live', S: 'shadow', O: 'shadow' });
  const mk = (sid, n, usd, okEvery) => Array.from({ length: n }, (_, i) => ({ session_id: sid, usd, success: i % okEvery !== 0 }));
  const tasks = [...mk('L', 100, 0.1, 10), ...mk('S', 100, 0.2, 10)];
  const g = cpt.report(tasks, { trim: { L: 'live', S: 'shadow' } }).features.trim.gate;
  assert.equal(g.ab_to_live, true);
  const few = cpt.report(tasks.slice(0, 150), { trim: { L: 'live', S: 'shadow' } }).features.trim.gate;
  assert.equal(few.enough_tasks, false);
  assert.equal(few.ab_to_live, false);
});

test('redact removes keys and tokens before a provider sees the text', () => {
  const out = cpt.redact('use sk-ant-abcdefghijklmnop and token: abcdefgh12345678 then go');
  assert.ok(!out.includes('abcdefghijklmnop'));
  assert.ok(!out.includes('abcdefgh12345678'));
  assert.ok(out.endsWith('then go'));
});

test('jev ask fails with a reason when no key exists', async () => {
  const home = tmp();
  await withEnv({ HOME: home, TYPESAFE_API_KEY: null }, async () => {
    const r = await ask({ state: {}, questions: {}, feature: 'test', fetchImpl: () => assert.fail('no call without a key') });
    assert.equal(r.ok, false);
    assert.match(r.error, /^jev credentials:/);
  });
  fs.rmSync(home, { recursive: true });
});

test('jev ask returns answers and logs one call row', async () => {
  const data = tmp();
  const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ answers: { correction: { noul: 0.2 } }, usage: { input_tokens: 1000 }, model: 'jev-test' }) });
  await withEnv({ TYPESAFE_API_KEY: 'test-key', SYSTEM_ONE_DATA: data, CLAUDE_PLUGIN_DATA: null }, async () => {
    const r = await ask({ state: { message: 'x' }, questions: {}, feature: 'test', fetchImpl });
    assert.equal(r.ok, true);
    assert.equal(r.model, 'jev-test');
    assert.equal(r.usd, 0.000042);
  });
  const files = fs.readdirSync(data).filter((f) => f.startsWith('calls-'));
  assert.equal(files.length, 1);
  const row = JSON.parse(fs.readFileSync(path.join(data, files[0]), 'utf8'));
  assert.equal(row.feature, 'test');
  assert.ok(!JSON.stringify(row).includes('test-key'));
  fs.rmSync(data, { recursive: true });
});
