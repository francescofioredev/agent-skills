import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { rewrite } from '../../hooks/browse.mjs';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'hooks', 'browse.mjs');
const COMPUTER = 'mcp__claude-in-chrome__computer';
const BATCH = 'mcp__claude-in-chrome__browser_batch';

function run(payload, env = {}) {
  const data = mkdtempSync(join(tmpdir(), 'browse-'));
  const base = { ...process.env };
  delete base.CLAUDE_PLUGIN_DATA;
  delete base.CLAUDE_PLUGIN_OPTION_BROWSE_SCALE;
  const e = { ...base, SYSTEM_ONE_DATA: data, SYSTEM_ONE_TRANSPORT: 'replay', ...env };
  const r = spawnSync(process.execPath, [script], { input: JSON.stringify(payload), env: e, encoding: 'utf8', timeout: 10000 });
  return { ...r, data };
}

const pre = (tool_name, tool_input, extra = {}) => ({
  session_id: 's-browse',
  hook_event_name: 'PreToolUse',
  permission_mode: 'default',
  tool_name,
  tool_input,
  ...extra,
});

async function waitFor(file, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (existsSync(file) && readFileSync(file, 'utf8').trim()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.fail(`no ${file}`);
}

test('live adds the scale to a screenshot and keeps every other field', () => {
  const r = run(pre(COMPUTER, { action: 'screenshot', tabId: 7, save_to_disk: true }), { SYSTEM_ONE_BROWSE: 'live' });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout).hookSpecificOutput;
  assert.equal(out.hookEventName, 'PreToolUse');
  assert.equal(out.permissionDecision, undefined);
  assert.deepEqual(out.updatedInput, { action: 'screenshot', tabId: 7, save_to_disk: true, scale: 0.5 });
});

test('live scales a zoom and leaves an explicit scale alone', () => {
  const zoom = run(pre(COMPUTER, { action: 'zoom', tabId: 1, region: [0, 0, 100, 50] }), { SYSTEM_ONE_BROWSE: 'live' });
  assert.equal(JSON.parse(zoom.stdout).hookSpecificOutput.updatedInput.scale, 0.5);
  const kept = run(pre(COMPUTER, { action: 'screenshot', tabId: 1, scale: 1 }), { SYSTEM_ONE_BROWSE: 'live' });
  assert.equal(kept.status, 0, kept.stderr);
  assert.equal(kept.stdout, '');
});

test('live passes clicks and other tools through', () => {
  for (const [name, input] of [
    [COMPUTER, { action: 'left_click', tabId: 1, ref: 'ref_3' }],
    ['mcp__claude-in-chrome__read_page', { tabId: 1, filter: 'interactive' }],
  ]) {
    const r = run(pre(name, input), { SYSTEM_ONE_BROWSE: 'live' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, '');
  }
});

test('live rewrites each unscaled screenshot inside a batch', () => {
  const actions = [
    { name: 'computer', input: { action: 'left_click', tabId: 1, ref: 'ref_1' } },
    { name: 'computer', input: { action: 'screenshot', tabId: 1 } },
    { name: COMPUTER, input: { action: 'zoom', tabId: 1, region: [0, 0, 10, 10] } },
    { name: 'computer', input: { action: 'screenshot', tabId: 1, scale: 0.8 } },
    { name: 'navigate', input: { tabId: 1, url: 'http://localhost:8080' } },
  ];
  const r = run(pre(BATCH, { actions }), { SYSTEM_ONE_BROWSE: 'live' });
  assert.equal(r.status, 0, r.stderr);
  const got = JSON.parse(r.stdout).hookSpecificOutput.updatedInput.actions;
  assert.deepEqual(got.map((a) => a.input.scale), [undefined, 0.5, 0.5, 0.8, undefined]);
  assert.deepEqual(got[0], actions[0]);
  assert.deepEqual(got[4], actions[4]);
});

test('the scale option is used and clamped to 0.25..1', () => {
  const input = { action: 'screenshot', tabId: 1 };
  for (const [raw, want] of [['0.3', 0.3], ['0.1', 0.25], ['2', 1], ['nope', 0.5], ['', 0.5]]) {
    const r = run(pre(COMPUTER, input), { SYSTEM_ONE_BROWSE: 'live', CLAUDE_PLUGIN_OPTION_BROWSE_SCALE: raw });
    assert.equal(JSON.parse(r.stdout).hookSpecificOutput.updatedInput.scale, want, raw);
  }
});

test('auto mode leaves the call unchanged and logs the skip', () => {
  const r = run(pre(COMPUTER, { action: 'screenshot', tabId: 1 }, { permission_mode: 'auto' }), { SYSTEM_ONE_BROWSE: 'live' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
  const [line] = readFileSync(join(r.data, 'shadow', 'browse.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(line.would.skip, 'auto_mode');
  assert.equal(line.applied, false);
});

test('off prints nothing and logs nothing', () => {
  const r = run(pre(COMPUTER, { action: 'screenshot', tabId: 1 }), { SYSTEM_ONE_BROWSE: 'off' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
  assert.ok(!existsSync(join(r.data, 'shadow', 'browse.jsonl')));
});

test('shadow prints nothing and logs the count it would rewrite', async () => {
  const actions = [
    { name: 'computer', input: { action: 'screenshot', tabId: 1 } },
    { name: 'computer', input: { action: 'screenshot', tabId: 2 } },
  ];
  const r = run(pre(BATCH, { actions }), { SYSTEM_ONE_BROWSE: 'shadow' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
  const file = join(r.data, 'shadow', 'browse.jsonl');
  await waitFor(file);
  const line = JSON.parse(readFileSync(file, 'utf8').trim());
  assert.deepEqual(line.would, { action: 'rewrite', rewritten: 2 });
  assert.equal(line.applied, false);
  assert.equal(line.usd, 0);
});

test('bad input fails open', () => {
  const r = spawnSync(process.execPath, [script], { input: '{not json', env: { ...process.env, SYSTEM_ONE_BROWSE: 'live', SYSTEM_ONE_DATA: mkdtempSync(join(tmpdir(), 'browse-')) }, encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
  assert.deepEqual(rewrite(BATCH, { actions: 'x' }, 0.5), { input: { actions: 'x' }, rewritten: 0 });
  assert.deepEqual(rewrite(COMPUTER, null, 0.5), { input: null, rewritten: 0 });
});
