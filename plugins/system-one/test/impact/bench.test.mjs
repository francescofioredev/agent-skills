import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  FIXTURES, adoption, childEnv, claudeArgs, estimate, estimateByModel, markdown, markdownByModel, markdownEstimate, modeEnv,
  modelsOf, parseStream, plan, prepare, selectTasks, summarize,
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

test('the benchmark has 24 base and 12 hard tasks covering every type', () => {
  assert.equal(TASKS.filter((t) => t.tier === 'base').length, 24);
  assert.equal(TASKS.filter((t) => t.tier === 'hard').length, 12);
  assert.equal(new Set(TASKS.map((t) => t.id)).size, TASKS.length);
  for (const type of TYPES) assert.ok(TASKS.some((t) => t.type === type), type);
  for (const t of TASKS) {
    assert.ok(t.what && t.prompt && t.grade && t.tier, t.id);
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

test('hard fixtures carry the planted facts', () => {
  const body = (id) => Object.values(taskById(id).files()).join('\n');
  assert.match(body('big-log-flag'), /payments\.v2_router rollout 100%/);
  assert.match(body('big-chats'), /C-01733.*Lyon/);
  assert.match(body('big-catalog-safety'), /TOY-60417/);
  assert.match(body('many-notes'), /every 45 days/);
  const issues = JSON.parse(body('many-dupes'));
  for (const n of [41, 117, 150, 203, 222, 288]) assert.ok(issues.some((i) => i.number === n), n);
  for (const n of [12, 58, 97, 141, 176]) assert.match(body('many-tickets'), new RegExp(`T-${String(n).padStart(3, '0')}`));
  const minutes = body('doc-split-quote');
  assert.match(minutes, /below one percent through\n+the end of the year/);
  assert.doesNotMatch(minutes, /below one percent through the end of the year/);
  assert.match(minutes, /below two percent through the end of the quarter/);
  for (const t of TASKS.filter((x) => x.tier === 'hard' && x.type !== 'big')) {
    for (const body of Object.values(t.files())) if (body?.copy) assert.ok(fs.statSync(path.join(FIXTURES, body.copy)).size < 5 * 2 ** 20, body.copy);
  }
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

test('selectTasks and plan expand tasks, tiers, arms, models and runs', () => {
  assert.equal(selectTasks('').length, TASKS.length);
  assert.equal(selectTasks('hard').length, 12);
  assert.equal(selectTasks('base,big-chats').length, 25);
  assert.throws(() => selectTasks('nope'), /unknown task nope/);
  const id = TASKS[0].id;
  assert.equal(taskById(id), TASKS[0]);
  assert.deepEqual(modelsOf({ model: 'sonnet', models: '' }), ['sonnet']);
  assert.deepEqual(modelsOf({ model: 'sonnet', models: 'sonnet, haiku' }), ['sonnet', 'haiku']);
  const jobs = plan({ tasks: `${id},${TASKS[1].id}`, arms: 'on, off', runs: '2', model: 'sonnet', models: 'sonnet,haiku' });
  assert.equal(jobs.length, 16);
  assert.equal(jobs[0].key, `${id}.on.sonnet.1`);
  assert.equal(new Set(jobs.map((j) => j.key)).size, 16);
  assert.equal(jobs.filter((j) => j.model === 'haiku').length, 8);
});

test('claudeArgs loads the plugin only on the on arm', () => {
  const o = { model: 'sonnet', 'max-budget-usd': 1, tools: 'Read,Grep,Glob,Bash,Skill,ToolSearch', plugin: '/p', bare: false };
  const off = claudeArgs(TASKS[0], 'off', o);
  const on = claudeArgs(TASKS[0], 'on', o);
  assert.ok(off.includes('--restricted'));
  assert.ok(!off.includes('--plugin-dir'));
  assert.ok(!off.includes('--strict-mcp-config'));
  assert.equal(on[on.indexOf('--plugin-dir') + 1], '/p');
  assert.ok(on.includes('mcp__plugin_system-one_system-one'));
  assert.ok(!on.includes('--bare'));
  assert.ok(claudeArgs(TASKS[0], 'off', { ...o, bare: true }).includes('--bare'));
  for (const a of [on, off]) assert.equal(a[a.indexOf('--tools') + 1], o.tools);
  assert.equal(off[off.indexOf('--model') + 1], 'sonnet');
  const h = claudeArgs(TASKS[0], 'off', o, 'haiku');
  assert.equal(h[h.indexOf('--model') + 1], 'haiku');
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
  assert.deepEqual(p.plugin_tools, { find_in: 1 });
  assert.equal(p.toolsearch_calls, 0);
  assert.equal(p.plugin_errors, 0);
});

test('parseStream counts ToolSearch, Skill and plugin errors', () => {
  const P = 'mcp__plugin_system-one_system-one__';
  const lines = [
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'ToolSearch', input: { query: `select:${P}judge` } }, { type: 'tool_use', id: 's1', name: 'Skill', input: { skill: 'system-one:system-one-tools' } }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: [{ type: 'tool_reference', tool_name: `${P}judge` }] }] } },
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'j1', name: `${P}judge` }, { type: 'tool_use', id: 'j2', name: `${P}judge` }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'j1', is_error: true, content: 'too long' }, { type: 'tool_result', tool_use_id: 'j2', content: '{"usd":0.002}' }] } },
  ].map((m) => JSON.stringify(m));
  const p = parseStream(lines);
  assert.equal(p.toolsearch_calls, 1);
  assert.equal(p.toolsearch_found_plugin, true);
  assert.equal(p.skill_calls, 1);
  assert.deepEqual(p.plugin_tools, { judge: 2 });
  assert.equal(p.plugin_errors, 1);
  assert.equal(p.plugin_usd, 0.002);
  const miss = parseStream([JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't', name: 'ToolSearch' }] } }),
    JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't', content: 'No matching tools' }] } })]);
  assert.equal(miss.toolsearch_found_plugin, false);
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

test('adoption reports on-arm plugin use per model and type', () => {
  const rows = [
    { arm: 'on', model: 'haiku', type: 'big', plugin_tools: { find_in: 2 }, toolsearch_calls: 1, skill_calls: 0, plugin_errors: 1 },
    { arm: 'on', model: 'haiku', type: 'big', plugin_tools: {}, toolsearch_calls: 0, skill_calls: 1, plugin_errors: 0 },
    { arm: 'off', model: 'haiku', type: 'big', plugin_tools: {} },
    { arm: 'on', type: 'log', plugin_calls: 1 },
  ];
  const a = adoption(rows);
  const big = a.find((x) => x.model === 'haiku' && x.type === 'big');
  assert.deepEqual({ runs: big.runs, share: big.share, toolsearch: big.toolsearch, skill: big.skill, errors: big.errors, tools: big.tools },
    { runs: 2, share: 0.5, toolsearch: 1, skill: 1, errors: 1, tools: { find_in: 2 } });
  assert.equal(a.find((x) => x.type === 'log').model, 'sonnet');
});

test('estimateByModel scales per model and tier, imputing a missing cell', () => {
  const r = (model, tier, usd, wall) => ({ model, tier, arm: 'off', cost_usd: usd, plugin_usd: 0, wall_ms: wall });
  const rows = [r(undefined, undefined, 0.04, 20000), r('sonnet', 'hard', 0.2, 60000), r('haiku', 'base', 0.01, 10000)];
  const tasks = [{ tier: 'base' }, { tier: 'base' }, { tier: 'hard' }];
  const e = estimateByModel(rows, { tasks, arms: 2, runs: 3, models: ['sonnet', 'haiku'], concurrency: 2 });
  assert.equal(e.runs, 36);
  assert.equal(e.models.sonnet.cells.base.usd_per_run, 0.04);
  assert.equal(e.models.sonnet.cells.base.runs, 12);
  assert.equal(e.models.haiku.cells.hard.usd_per_run, 0.05);
  assert.match(e.models.haiku.cells.hard.imputed, /sonnet/);
  assert.equal(e.models.sonnet.usd, 1.68);
  assert.doesNotMatch(markdownEstimate(e), /undefined|NaN/);
});

test('markdownByModel splits tables by model and tier', () => {
  const rows = [
    { ...row('a', 'on', true, 1, 1000), model: 'haiku', tier: 'hard', type: 'big', plugin_tools: { find_in: 1 } },
    { ...row('a', 'off', false, 2, 1000), model: 'haiku', tier: 'hard', type: 'big' },
    { ...row('b', 'on', true, 1, 1000), type: 'log' },
    { ...row('b', 'off', true, 1, 1000), type: 'log' },
  ];
  const md = markdownByModel(rows, { boot: 50 });
  assert.match(md, /### haiku/);
  assert.match(md, /### sonnet/);
  assert.match(md, /find_in×1/);
  assert.doesNotMatch(md, /undefined|NaN/);
});
