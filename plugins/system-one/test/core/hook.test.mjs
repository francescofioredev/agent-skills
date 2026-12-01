import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const hooks = join(here, '../fixtures/core/hooks');
const plugin = join(here, '../..');
const payload = JSON.stringify({
  session_id: 'sess-1',
  hook_event_name: 'UserPromptSubmit',
  cwd: '/repo',
  prompt: 'fix the test',
});

function run(script, env, input = payload) {
  const data = mkdtempSync(join(tmpdir(), 'so-hook-'));
  const e = { ...process.env, SYSTEM_ONE_DATA: data, ...env };
  delete e.CLAUDE_PLUGIN_DATA;
  const r = spawnSync(process.execPath, [script], { input, env: e, encoding: 'utf8', timeout: 10000 });
  return { ...r, data, log: join(data, 'shadow', 'router.jsonl') };
}

const lines = (file) => readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));

async function waitFor(file, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (existsSync(file) && readFileSync(file, 'utf8').trim()) return true;
    await sleep(25);
  }
  return false;
}

test('a throwing live handler exits 0 with empty stdout and logs the error', () => {
  const r = run(join(hooks, 'throws.mjs'), { SYSTEM_ONE_ROUTER: 'live' });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
  const [l] = lines(r.log);
  assert.equal(l.error, 'handler exploded');
  assert.equal(l.applied, false);
});

test('a live handler output is printed as JSON and logged as applied', () => {
  const r = run(join(hooks, 'output.mjs'), { SYSTEM_ONE_ROUTER: 'live' });
  assert.equal(r.status, 0);
  assert.deepEqual(JSON.parse(r.stdout), {
    hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: 'hint' },
  });
  const [l] = lines(r.log);
  assert.equal(l.applied, true);
  assert.equal(l.live, true);
  assert.equal(l.seen, 'fix the test', 'ctx.log fields land on the line');
  assert.deepEqual(l.would, { action: 'inject' });
  assert.equal(l.session_id, 'sess-1');
});

test('shadow prints nothing and the detached child writes the line', async () => {
  const r = run(join(hooks, 'output.mjs'), { SYSTEM_ONE_ROUTER: 'shadow' });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
  assert.ok(await waitFor(r.log), 'shadow line written');
  const [l] = lines(r.log);
  assert.equal(l.mode, 'shadow');
  assert.equal(l.live, false);
  assert.equal(l.applied, false);
  assert.deepEqual(l.would, { action: 'inject' });
  await sleep(50);
  assert.deepEqual(readdirSync(join(r.data, 'tmp')), [], 'payload file removed');
});

test('ab in the shadow bucket behaves like shadow', async () => {
  const { abBucket } = await import('../../lib/config.mjs');
  let sid = 'a';
  while (abBucket('router', sid)) sid += 'a';
  const r = run(join(hooks, 'output.mjs'), { SYSTEM_ONE_ROUTER: 'ab' }, JSON.stringify({ session_id: sid }));
  assert.equal(r.stdout, '');
  assert.ok(await waitFor(r.log));
  assert.equal(lines(r.log)[0].mode, 'ab');
});

test('off writes nothing', () => {
  const r = run(join(hooks, 'output.mjs'), { SYSTEM_ONE_ROUTER: 'off' });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
  assert.equal(existsSync(r.log), false);
});

test('a budget stop logs budget and prints nothing', () => {
  const r = run(join(hooks, 'output.mjs'), { SYSTEM_ONE_ROUTER: 'live', SYSTEM_ONE_DAILY_USD: '0' });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
  assert.equal(lines(r.log)[0].error, 'budget');
});

test('a slow handler times out, exits 0 and prints nothing', () => {
  const r = run(join(hooks, 'slow.mjs'), { SYSTEM_ONE_ROUTER: 'live' });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
  assert.match(lines(r.log)[0].error, /^timeout after 100 ms$/);
});

test('bad stdin exits 0 with empty stdout', () => {
  const r = run(join(hooks, 'output.mjs'), { SYSTEM_ONE_ROUTER: 'live' }, '{not json');
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
  assert.match(lines(r.log)[0].error, /^hook: /);
});

test('the shipped stub hooks are pass-through', () => {
  for (const [file, feature] of [
    ['router.mjs', 'ROUTER'],
    ['post-tool.mjs', 'TRIM'],
    ['stop-check.mjs', 'STOP'],
    ['compact.mjs', 'COMPACT'],
  ]) {
    const r = run(join(plugin, 'hooks', file), { [`SYSTEM_ONE_${feature}`]: 'live' });
    assert.equal(r.status, 0, file);
    assert.equal(r.stdout, '', file);
  }
});
