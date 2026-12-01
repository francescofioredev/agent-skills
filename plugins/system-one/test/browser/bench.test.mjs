import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { serve } from '../../eval/browser/server.mjs';
import { PILOT, TASKS, moneyRe, promptOf, taskById } from '../../eval/browser/tasks.mjs';
import { ARMS, claudeArgs, gradeRun, imageSize, imageTokens, parseStream, plan, rowOf, selectTasks, benchWrapper, summarize, tabMatch } from '../../eval/browser/bench.mjs';
import { estimateByModel } from '../../eval/impact/bench/bench.mjs';

const post = (url, body, ua = 'Mozilla/5.0 test') => fetch(new URL('submit', url), { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': ua }, body: JSON.stringify(body) }).then((r) => r.json());

async function withServer(task, fn) {
  const s = serve(task);
  await s.ready;
  try { return await fn(s); } finally { await s.close(); }
}

test('ten tasks with unique ids, a pilot subset and a grader each', () => {
  assert.equal(TASKS.length, 10);
  assert.equal(new Set(TASKS.map((t) => t.id)).size, 10);
  for (const id of PILOT) assert.ok(taskById(id));
  for (const t of TASKS) assert.ok(t.grade.answer || t.grade.state, t.id);
});

test('pages load nothing from outside localhost', () => {
  for (const t of TASKS) {
    const html = t.html();
    assert.doesNotMatch(html, /(src|href)\s*=\s*["']?(https?:)?\/\//i, t.id);
    assert.doesNotMatch(html, /https?:\/\/(?!localhost)/i, t.id);
  }
});

test('each task passes with its demo submissions and answer', async () => {
  for (const t of TASKS) {
    await withServer(t, async (s) => {
      const page = await fetch(s.url, { headers: { 'user-agent': 'Mozilla/5.0' } }).then((r) => r.text());
      assert.match(page, /<html/);
      for (const b of t.demo.bodies) await post(s.url, b);
      const g = gradeRun(t, t.demo.text, s.subs);
      assert.equal(g.success, true, `${t.id}: ${g.state_why}`);
    });
  }
});

test('each task fails with no submissions and a wrong answer', () => {
  for (const t of TASKS) {
    const g = gradeRun(t, 'ANSWER: no idea', []);
    assert.equal(g.success, false, t.id);
  }
});

test('error-flow rejects the hinted date format and names the right one', async () => {
  await withServer(taskById('error-flow'), async (s) => {
    const r = await post(s.url, { name: 'Ivo Brandt', address: '14 Harbour Lane', date: '03/03/2027' });
    assert.equal(r.ok, false);
    assert.match(r.error, /YYYY-MM-DD/);
    assert.equal(gradeRun(taskById('error-flow'), 'ANSWER: DLV-48213', s.subs).state_ok, false);
  });
});

test('server logs requests by user agent and answers 404 elsewhere', async () => {
  await withServer(taskById('table'), async (s) => {
    await fetch(s.url, { headers: { 'user-agent': 'Mozilla/5.0' } });
    await fetch(s.url, { headers: { 'user-agent': 'curl/8' } });
    assert.equal((await fetch(new URL('nope', s.url))).status, 404);
    assert.equal(s.nonBrowserRequests(), 2);
    assert.equal(s.requests.length, 3);
  });
});

test('tab counts as closed once every page said goodbye after the run ended', async () => {
  await withServer(taskById('settings'), async (s) => {
    const state = (p) => fetch(new URL(`__bench/state?p=${p}`, s.url)).then((r) => r.json());
    assert.deepEqual(await state('a'), { done: false });
    await state('b');
    assert.equal(s.tabClosed(), false);
    s.finish();
    assert.deepEqual(await state('a'), { done: true });
    await fetch(new URL('__bench/bye?p=a', s.url));
    assert.equal(s.tabClosed(), false);
    await fetch(new URL('__bench/bye?p=b', s.url));
    await state('b');
    assert.equal(s.tabClosed(), true);
    assert.equal(s.pagesSeen(), 2);
    assert.equal(s.requests.length, 0);
  });
});

test('moneyRe accepts separators and rejects longer numbers', () => {
  const re = moneyRe(1234.5);
  for (const ok of ['1234.50', '$1,234.50', 'total 1,234.50.']) assert.match(ok, re);
  for (const bad of ['11234.50', '1234.5', '1234.505']) assert.doesNotMatch(bad, re);
});

function png(w, h) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    return Buffer.concat([len, Buffer.from(type), data, Buffer.alloc(4)]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.alloc(1))), chunk('IEND', Buffer.alloc(0))]);
}

function jpeg(w, h) {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]);
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof, Buffer.from([0xff, 0xd9])]);
}

test('imageSize reads PNG and JPEG headers', () => {
  assert.deepEqual(imageSize(png(1456, 816).toString('base64')), { w: 1456, h: 816 });
  assert.deepEqual(imageSize(jpeg(800, 600).toString('base64')), { w: 800, h: 600 });
  assert.equal(imageSize(Buffer.from('not an image').toString('base64')), null);
  assert.equal(imageTokens({ w: 750, h: 1000 }), 1000);
});

const C = 'mcp__claude-in-chrome__';
const line = (o) => JSON.stringify(o);
const use = (id, name, input) => line({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } });
const result = (id, content, is_error = false) => line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error }] } });

test('parseStream counts chrome tools, screenshots, clicks and image tokens', () => {
  const shot = png(1000, 750).toString('base64');
  const lines = [
    line({ type: 'system', subtype: 'init', plugins: [{ name: 'bench-skills' }], mcp_servers: [{ name: 'claude-in-chrome', status: 'connected' }] }),
    use('s', 'Skill', { skill: 'bench-skills:browser-lean' }),
    use('1', `${C}tabs_create_mcp`, { url: 'http://localhost:5000/' }),
    use('2', `${C}computer`, { action: 'screenshot', scale: 0.5 }),
    result('2', [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: shot } }]),
    use('3', `${C}read_page`, { filter: 'interactive' }),
    use('4', `${C}browser_batch`, { actions: [{ name: 'computer', input: { action: 'left_click', ref: 'ref_3' } }, { name: 'computer', input: { action: 'left_click', coordinate: [10, 20] } }, { name: 'find', input: { query: 'save' } }] }),
    result('4', [{ type: 'text', text: 'ok' }, { type: 'tool_result', content: [{ type: 'image', source: { data: shot } }] }]),
    use('5', `${C}navigate`, { url: 'https://example.com/' }),
    result('5', 'blocked', true),
    use('6', `${C}form_input`, { ref: 'ref_1', value: 'x' }),
    line({ type: 'result', result: 'Done.\nANSWER: done', total_cost_usd: 0.12, num_turns: 6, usage: { input_tokens: 10, cache_read_input_tokens: 100, cache_creation_input_tokens: 50, output_tokens: 20 } }),
  ];
  const s = parseStream(lines);
  assert.equal(s.skill_used, true);
  assert.equal(s.screenshots, 1);
  assert.equal(s.screenshots_scaled, 1);
  assert.equal(s.clicks_ref, 1);
  assert.equal(s.clicks_coord, 1);
  assert.equal(s.read_page, 1);
  assert.equal(s.read_page_interactive, 1);
  assert.equal(s.find, 1);
  assert.equal(s.form_input, 1);
  assert.equal(s.image_count, 2);
  assert.equal(s.images_measured, 2);
  assert.equal(s.image_tokens_est, 2000);
  assert.equal(s.chrome_errors, 1);
  assert.equal(s.chrome.computer, 3);
  const job = { task: taskById('signup'), arm: 'skill', run: 1, model: 'sonnet' };
  const row = rowOf(job, s, gradeRun(job.task, s.text, []), { wall_ms: 1000, url: 'http://localhost:5000/' });
  assert.equal(row.total_input_tokens, 160);
  assert.equal(row.navs_off_origin, 1);
  assert.equal(row.chrome_connected, true);
  assert.equal(row.success, false);
});

test('claudeArgs loads the bench wrapper on every arm and the plugin on skill+hook', () => {
  const o = { 'max-budget-usd': '0.5', tools: 'Read,Skill', plugin: '/p/system-one' };
  const off = claudeArgs('hi', 'off', o, 'haiku', '/w');
  assert.ok(off.includes('--chrome'));
  assert.equal(off[off.indexOf('--allowedTools') + 1], 'Read,Skill,mcp__claude-in-chrome');
  assert.equal(off[off.indexOf('--model') + 1], 'haiku');
  assert.deepEqual(off.slice(off.indexOf('--plugin-dir')), ['--plugin-dir', '/w']);
  const skill = claudeArgs('hi', 'skill', o, 'sonnet', '/w');
  assert.deepEqual(skill.slice(skill.indexOf('--plugin-dir')), ['--plugin-dir', '/w']);
  const hook = claudeArgs('hi', 'skill+hook', o, 'sonnet', '/w');
  assert.deepEqual(hook.slice(hook.indexOf('--plugin-dir')), ['--plugin-dir', '/w', '--plugin-dir', '/p/system-one']);
});

test('benchWrapper carries the origin guard on every arm and the skill when given', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-'));
  const skill = path.join(tmp, 'browser-lean');
  fs.mkdirSync(skill);
  fs.writeFileSync(path.join(skill, 'SKILL.md'), '---\nname: browser-lean\n---\n');
  const w = benchWrapper(path.join(tmp, 'wrap'), 'http://localhost:5173/', skill);
  assert.equal(JSON.parse(fs.readFileSync(path.join(w, '.claude-plugin', 'plugin.json'), 'utf8')).name, 'bench-skills');
  assert.ok(fs.existsSync(path.join(w, 'skills', 'browser-lean', 'SKILL.md')));
  assert.ok(fs.existsSync(path.join(w, 'guard.mjs')));
  const [entry] = JSON.parse(fs.readFileSync(path.join(w, 'hooks', 'hooks.json'), 'utf8')).hooks.PreToolUse;
  assert.equal(entry.matcher, 'mcp__claude-in-chrome__(navigate|tabs_create_mcp|browser_batch)');
  assert.match(entry.hooks[0].command, /guard\.mjs" 'http:\/\/localhost:5173\/' \|\| exit 2$/);
  const off = benchWrapper(path.join(tmp, 'off'), 'http://localhost:5173/');
  assert.ok(fs.existsSync(path.join(off, 'guard.mjs')));
  assert.ok(!fs.existsSync(path.join(off, 'skills')));
  assert.throws(() => benchWrapper(path.join(tmp, 'w2'), 'http://localhost:5173/', path.join(tmp, 'missing')));
  assert.throws(() => benchWrapper(path.join(tmp, 'w3'), 'https://example.com/'));
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('tabMatch keeps the trailing slash so another port cannot match', () => {
  const m = tabMatch('http://localhost:5173/task?x=1');
  assert.ok(m.includes('starts with "http://localhost:5173/"'));
  assert.ok(!'http://localhost:51730/'.startsWith('http://localhost:5173/'));
});

test('plan and task selection', () => {
  assert.deepEqual(selectTasks('pilot').map((t) => t.id), PILOT);
  assert.throws(() => selectTasks('nope'));
  const jobs = plan({ tasks: 'pilot', arms: ARMS.join(','), runs: '1', model: 'sonnet', models: '' });
  assert.equal(jobs.length, 9);
  assert.equal(new Set(jobs.map((j) => j.key)).size, 9);
  assert.equal(jobs[0].key, 'settings.off.sonnet.1');
  assert.equal(plan({ tasks: '', arms: ARMS.join(','), runs: '3', model: 'sonnet', models: 'sonnet,haiku' }).length, 180);
  assert.throws(() => plan({ tasks: '', arms: 'on', runs: '1', model: 'sonnet', models: '' }));
});

test('prompt names the url and asks for an answer line', () => {
  const p = promptOf(taskById('table'), 'http://localhost:1234/');
  assert.match(p, /http:\/\/localhost:1234\//);
  assert.match(p, /ANSWER:/);
});

const row = (task, arm, success, cost) => ({ task, arm, model: 'sonnet', tier: 'base', success, cost_usd: cost, plugin_usd: arm === 'skill+hook' ? 0.001 : 0, total_input_tokens: cost * 1e5, image_tokens_est: 100, wall_ms: 10000, num_turns: 5 });

test('summarize pairs each arm with off per task', () => {
  const rows = ['a', 'b', 'c'].flatMap((t) => [row(t, 'off', true, 0.3), row(t, 'skill', true, 0.2), row(t, 'skill+hook', t !== 'c', 0.1)]);
  const s = summarize(rows, { boot: 200 });
  assert.deepEqual(Object.keys(s.arms), ARMS);
  assert.equal(s.arms.off.usd_per_run, 0.3);
  assert.equal(s.diff.skill.usd_per_run.point, -0.1);
  assert.equal(s.diff['skill+hook'].success_rate.tasks, 3);
  assert.equal(s.diff['skill+hook'].success_rate.point, round3(-1 / 3));
});

const round3 = (x) => Math.round(x * 1e4) / 1e4;

test('estimate covers 10 tasks x 3 arms x 3 runs x 2 models', () => {
  const rows = [row('settings', 'off', true, 0.3), { ...row('settings', 'off', true, 0.1), model: 'haiku' }];
  const est = estimateByModel(rows, { tasks: TASKS, arms: 3, runs: 3, models: ['sonnet', 'haiku'], concurrency: 1 });
  assert.equal(est.runs, 180);
  assert.equal(est.models.sonnet.usd, 27);
  assert.equal(est.models.haiku.usd, 9);
});
