import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  FIXTURES, childEnv, claudeArgs, estimate, markdown, modeEnv, parseStream, plan, prepare, selectTasks, summarize,
} from '../../eval/impact/bench/bench.mjs';
import { answerOf, grade } from '../../eval/impact/bench/graders.mjs';
import { TASKS, TYPES, taskById } from '../../eval/impact/bench/tasks.mjs';
import * as F from '../../eval/impact/bench/fixtures.mjs';

test('answerOf takes the last ANSWER line in any case', () => {
  assert.deepEqual(answerOf('notes\nANSWER: first\nanswer: second'), { answer: 'second', answer_line: true });
  assert.deepEqual(answerOf('**Answer:** the pool'), { answer: 'the pool', answer_line: true });
  assert.deepEqual(answerOf('no line here'), { answer: 'no line here', answer_line: false });
});

test('grade applies all, any and none case-insensitively', () => {
  const spec = { all: [/connection pool/], any: ['db', /database/], none: [/cache/] };
  assert.equal(grade(spec, 'ANSWER: Connection Pool exhausted in the DB').success, true);
  assert.equal(grade(spec, 'ANSWER: connection pool exhausted').success, false);
  const bad = grade(spec, 'ANSWER: connection pool in the database, not the cache');
  assert.equal(bad.success, false);
  assert.equal(bad.forbidden.length, 1);
  assert.deepEqual(grade({}, '').missing, []);
});

test('the benchmark has 20 to 30 tasks covering every type', () => {
  assert.ok(TASKS.length >= 20 && TASKS.length <= 30, `${TASKS.length} tasks`);
  assert.equal(new Set(TASKS.map((t) => t.id)).size, TASKS.length);
  for (const type of TYPES) assert.ok(TASKS.some((t) => t.type === type), type);
  for (const t of TASKS) {
    assert.ok(t.what && t.prompt && t.grade, t.id);
    assert.match(t.prompt, /ANSWER/);
    assert.ok((t.grade.all?.length ?? 0) + (t.grade.any?.length ?? 0) > 0, t.id);
  }
});

test('every copied fixture exists', () => {
  const small = TASKS.filter((t) => t.type !== 'large');
  for (const t of small) {
    for (const [rel, body] of Object.entries(t.files())) {
      if (body?.copy) assert.ok(fs.existsSync(path.join(FIXTURES, body.copy)), `${t.id}: ${rel}`);
      else assert.equal(typeof body, 'string', `${t.id}: ${rel}`);
    }
  }
});

test('fixtures are deterministic per seed and carry the planted facts', () => {
  const log = (seed) => F.serviceLog({ seed, lines: 200, cause: 'FATAL [db] disk full', symptom: F.symptoms.dbwait });
  assert.equal(log(3), log(3));
  assert.notEqual(log(3), log(4));
  assert.match(log(3), /FATAL \[db\] disk full/);
  assert.equal(F.issues({ seed: 1, n: 10 }), F.issues({ seed: 1, n: 10 }));
  assert.notEqual(F.issues({ seed: 1, n: 10 }), F.issues({ seed: 2, n: 10 }));
  const inv = F.invoiceHtml();
  assert.match(inv, /INV-2026-0417/);
  assert.match(inv, /30 April 2026/);
});

test('prepare writes a task into a directory', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-'));
  try {
    const t = TASKS.find((x) => x.type === 'design');
    prepare(t, dir);
    for (const rel of Object.keys(t.files())) assert.ok(fs.statSync(path.join(dir, rel)).size > 0, rel);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('selectTasks and plan expand tasks, arms and runs', () => {
  assert.equal(selectTasks('').length, TASKS.length);
  assert.throws(() => selectTasks('nope'), /unknown task nope/);
  const id = TASKS[0].id;
  assert.equal(taskById(id), TASKS[0]);
  const jobs = plan({ tasks: `${id},${TASKS[1].id}`, arms: 'on, off', runs: '2' });
  assert.equal(jobs.length, 8);
  assert.equal(jobs[0].key, `${id}.on.1`);
  assert.equal(new Set(jobs.map((j) => j.key)).size, 8);
});

test('claudeArgs loads the plugin only on the on arm', () => {
  const o = { model: 'sonnet', 'max-budget-usd': 1, tools: 'Read', plugin: '/p', bare: false };
  const off = claudeArgs(TASKS[0], 'off', o);
  const on = claudeArgs(TASKS[0], 'on', o);
  assert.ok(off.includes('--restricted'));
  assert.ok(!off.includes('--plugin-dir'));
  assert.ok(!off.includes('--strict-mcp-config'));
  assert.equal(on[on.indexOf('--plugin-dir') + 1], '/p');
  assert.ok(on.includes('mcp__plugin_system-one_system-one'));
  assert.ok(!on.includes('--bare'));
  assert.ok(claudeArgs(TASKS[0], 'off', { ...o, bare: true }).includes('--bare'));
});

test('childEnv drops the parent session wiring and modeEnv maps modes', () => {
  const env = childEnv({ PATH: '/bin', CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', VSCODE_PID: '1', TERM_PROGRAM: 'x' }, { A: 'b' });
  assert.deepEqual(env, { PATH: '/bin', ENABLE_CLAUDEAI_MCP_SERVERS: 'false', A: 'b' });
  assert.deepEqual(modeEnv('router=live, trim=shadow'), { SYSTEM_ONE_ROUTER: 'live', SYSTEM_ONE_TRIM: 'shadow' });
  assert.deepEqual(modeEnv(''), {});
});

test('parseStream reads init, plugin spend and the result', () => {
  const lines = [
    JSON.stringify({ type: 'system', subtype: 'init', plugins: [{ name: 'system-one' }], mcp_servers: [{ name: 's', status: 'connected' }] }),
    JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'u1', name: 'mcp__plugin_system-one_system-one__find_in' }, { type: 'tool_use', id: 'u2', name: 'Read' }] } }),
    JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'u1', content: [{ type: 'text', text: '{"usd":0.0012}' }] }, { type: 'tool_result', tool_use_id: 'u2', content: '{"usd":9}' }] } }),
    'not json',
    JSON.stringify({ type: 'result', result: 'ANSWER: x', total_cost_usd: 0.5 }),
  ];
  const p = parseStream(lines);
  assert.deepEqual(p.plugins, ['system-one']);
  assert.deepEqual(p.mcp, ['s:connected']);
  assert.equal(p.plugin_calls, 1);
  assert.equal(p.plugin_usd, 0.0012);
  assert.equal(p.tools.Read, 1);
  assert.equal(p.text, 'ANSWER: x');
});

const row = (task, arm, success, cost, wall) => ({ task, arm, success, cost_usd: cost, plugin_usd: 0, wall_ms: wall, num_turns: 2, output_tokens: 10, plugin_calls: 0 });

test('summarize pairs tasks and estimate scales the observed means', () => {
  const rows = [row('a', 'on', true, 1, 1000), row('a', 'off', true, 2, 2000), row('b', 'on', false, 1, 1000), row('b', 'off', true, 2, 2000)];
  const s = summarize(rows, { boot: 200, seed: 1 });
  assert.equal(s.arms.on.success_rate, 0.5);
  assert.equal(s.arms.on.usd_per_success, 2);
  assert.equal(s.diff.usd_per_run.point, -1);
  assert.equal(s.diff.success_rate.point, -0.5);
  assert.equal(s.diff.usd_per_run.tasks, 2);
  const e = estimate(rows, { tasks: 24, arms: 2, runs: 3, concurrency: 2 });
  assert.equal(e.runs, 144);
  assert.equal(e.usd, 216);
  assert.equal(e.hours, 0.03);
  assert.doesNotMatch(markdown(s, e), /undefined|NaN/);
});
