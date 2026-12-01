import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decide } from '../../eval/browser/guard.mjs';

const GUARD = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'eval', 'browser', 'guard.mjs');
const ORIGIN = 'http://localhost:5173/';
const nav = (url) => ({ tool_name: 'mcp__claude-in-chrome__navigate', tool_input: { url, tabId: 1 } });
const batch = (actions) => ({ tool_name: 'mcp__claude-in-chrome__browser_batch', tool_input: { actions } });

test('the run origin is allowed in either spelling', () => {
  assert.equal(decide(nav('http://localhost:5173/'), ORIGIN), null);
  assert.equal(decide(nav('http://localhost:5173/task?id=3#top'), ORIGIN), null);
  assert.equal(decide(nav('http://127.0.0.1:5173/'), ORIGIN), null);
  assert.equal(decide({ tool_name: 'mcp__claude-in-chrome__tabs_create_mcp', tool_input: {} }, ORIGIN), null);
});

test('anything off the run origin is denied', () => {
  for (const url of [
    'https://example.com/',
    'http://localhost:8080/',
    'http://localhost:51730/',
    'https://localhost:5173/',
    'http://localhost:5173@example.com/',
    'javascript:alert(1)',
    'file:///etc/hosts',
    'localhost:5173/',
    '/task',
    'back',
    undefined,
  ]) assert.match(decide(nav(url), ORIGIN) ?? 'allowed', /outside http:\/\/localhost:5173\//, String(url));
});

test('a batch with one bad navigation is denied', () => {
  const good = { name: 'navigate', input: { url: 'http://localhost:5173/' } };
  const click = { name: 'computer', input: { action: 'left_click', coordinate: [1, 1] } };
  assert.equal(decide(batch([good, click]), ORIGIN), null);
  assert.match(decide(batch([good, click, { name: 'navigate', input: { url: 'https://example.com/' } }]), ORIGIN), /example\.com/);
  assert.match(decide(batch([{ name: 'mcp__claude-in-chrome__navigate', input: { url: 'http://localhost:9/' } }]), ORIGIN), /outside/);
  assert.match(decide(batch('navigate'), ORIGIN), /actions list/);
});

test('an unexpected tool or a non-localhost origin is refused', () => {
  assert.match(decide({ tool_name: 'Bash', tool_input: {} }, ORIGIN), /unexpected tool/);
  assert.throws(() => decide(nav('https://example.com/'), 'https://example.com/'));
});

const run = (stdin, origin = ORIGIN) => spawnSync(process.execPath, [GUARD, origin], { input: stdin, encoding: 'utf8' });

test('the hook command allows by silence and denies in JSON, failing closed', () => {
  const ok = run(JSON.stringify(nav('http://localhost:5173/')));
  assert.equal(ok.status, 0);
  assert.equal(ok.stdout, '');
  for (const [stdin, origin] of [[JSON.stringify(nav('https://example.com/')), ORIGIN], ['not json', ORIGIN], [JSON.stringify(nav('http://localhost:5173/')), '']]) {
    const r = run(stdin, origin);
    assert.equal(r.status, 0);
    const out = JSON.parse(r.stdout).hookSpecificOutput;
    assert.equal(out.hookEventName, 'PreToolUse');
    assert.equal(out.permissionDecision, 'deny');
    assert.match(out.permissionDecisionReason, /^bench guard: /);
  }
});
