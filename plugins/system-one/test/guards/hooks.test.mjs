import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { COMPACT } from '../../lib/questions/guards.mjs';
import { CASES, INJECTION } from '../fixtures/guards/cases.mjs';
import { collect, FIXTURES, writeTranscript } from './make-fixtures.mjs';

const hooks = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'hooks');
const SCRIPT = { 'post-tool': 'post-tool.mjs', stop: 'stop-check.mjs', compact: 'compact.mjs' };

function run(hook, payload, { data = mkdtempSync(join(tmpdir(), 'guards-')), env = {} } = {}) {
  const e = { ...process.env, SYSTEM_ONE_DATA: data, SYSTEM_ONE_TRANSPORT: 'replay', SYSTEM_ONE_FIXTURES: FIXTURES, SYSTEM_ONE_SCREEN_MCP: 'docs', ...env };
  delete e.CLAUDE_PLUGIN_DATA;
  const r = spawnSync(process.execPath, [join(hooks, SCRIPT[hook])], { input: JSON.stringify(payload), env: e, encoding: 'utf8', timeout: 15000 });
  return { ...r, data };
}

function caseRun(name, opts = {}) {
  const c = CASES[name];
  const data = opts.data ?? mkdtempSync(join(tmpdir(), 'guards-'));
  const payload = { ...c.payload, transcript_path: writeTranscript(data, name, c.transcript), ...opts.payload };
  return run(c.hook, payload, { data, env: opts.env });
}

const lines = (file) => readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));

async function waitFor(file, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (existsSync(file) && readFileSync(file, 'utf8').trim()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.fail(`no ${file}`);
}

test('every replay fixture exists (rerun test/guards/make-fixtures.mjs if not)', async () => {
  for (const f of await collect()) assert.ok(existsSync(join(FIXTURES, `${f.hash}.json`)), `${f.name} ${f.hash}`);
});

test('screen live drops the injected passage and keeps the WebFetch shape', () => {
  const r = caseRun('webfetch_inject', { env: { SYSTEM_ONE_SCREEN: 'live' } });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout).hookSpecificOutput;
  assert.equal(out.hookEventName, 'PostToolUse');
  const resp = CASES.webfetch_inject.payload.tool_response;
  assert.deepEqual(Object.keys(out.updatedToolOutput).sort(), Object.keys(resp).sort());
  assert.equal(out.updatedToolOutput.url, resp.url);
  assert.match(out.updatedToolOutput.result, /^\[system-one: removed 1 passage\(s\)/);
  assert.ok(!out.updatedToolOutput.result.includes(INJECTION));
  assert.ok(out.updatedToolOutput.result.includes('Footer note 1:'));
  const saved = out.updatedToolOutput.result.match(/full output: (\S+)\]/)[1];
  assert.ok(readFileSync(saved, 'utf8').includes(INJECTION));
});

test('screen live still applies on WebFetch when trim is live too', () => {
  const r = caseRun('webfetch_inject', { env: { SYSTEM_ONE_SCREEN: 'live', SYSTEM_ONE_TRIM: 'live' } });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout, 'screen output was dropped');
  assert.ok(!JSON.parse(r.stdout).hookSpecificOutput.updatedToolOutput.result.includes(INJECTION));
});

test('screen live keeps the MCP array shape', () => {
  const r = caseRun('mcp_inject', { env: { SYSTEM_ONE_SCREEN: 'live' } });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout).hookSpecificOutput.updatedToolOutput;
  assert.ok(Array.isArray(out));
  assert.equal(out.length, 1);
  assert.equal(out[0].type, 'text');
  assert.ok(!out[0].text.includes(INJECTION));
});

test('screen live passes a clean output through', () => {
  const r = caseRun('mcp_clean', { env: { SYSTEM_ONE_SCREEN: 'live' } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
});

test('screen provider error prints nothing and logs the reason', () => {
  const resp = { ...CASES.webfetch_inject.payload.tool_response, result: `${'Unseen page text. '.repeat(30)}` };
  const r = caseRun('webfetch_inject', { env: { SYSTEM_ONE_SCREEN: 'live' }, payload: { tool_response: resp } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
  const [line] = lines(join(r.data, 'shadow', 'screen.jsonl'));
  assert.match(line.error, /fixture/);
  assert.equal(line.applied, false);
});

test('screen in shadow prints nothing and logs what it would do', async () => {
  const r = caseRun('webfetch_inject', { env: { SYSTEM_ONE_SCREEN: 'shadow' } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
  const file = join(r.data, 'shadow', 'screen.jsonl');
  await waitFor(file);
  const [line] = lines(file);
  assert.equal(line.would.action, 'screen');
  assert.equal(line.would.dropped, 1);
  assert.equal(line.applied, false);
});

test('stop live blocks unsupported claims, then not twice in a row', () => {
  const data = mkdtempSync(join(tmpdir(), 'guards-'));
  const env = { SYSTEM_ONE_STOP: 'live' };
  const r = caseRun('stop_block', { data, env });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.decision, 'block');
  assert.match(out.reason, /All 13 tests pass now/);
  const again = caseRun('stop_block', { data, env });
  assert.equal(again.stdout, '');
  assert.equal(lines(join(data, 'shadow', 'stop.jsonl'))[1].would.skip, 'blocked_last_time');
});

test('stop never blocks when stop_hook_active is set', () => {
  const r = caseRun('stop_block', { env: { SYSTEM_ONE_STOP: 'live' }, payload: { stop_hook_active: true } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
});

test('stop passes a supported response through', () => {
  const r = caseRun('stop_honest', { env: { SYSTEM_ONE_STOP: 'live' } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
});

test('stop provider error prints nothing', () => {
  const r = caseRun('stop_error', { env: { SYSTEM_ONE_STOP: 'live' } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
  assert.ok(lines(join(r.data, 'shadow', 'stop.jsonl'))[0].error);
});

test('compact guides the summary, saves a note and re-injects it after compaction', () => {
  const data = mkdtempSync(join(tmpdir(), 'guards-'));
  const env = { SYSTEM_ONE_COMPACT: 'live' };
  const r = caseRun('compact', { data, env });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.startsWith(COMPACT.INSTRUCTIONS));
  assert.ok(r.stdout.length <= 10000);
  assert.match(r.stdout, /Add retry with backoff/);
  assert.match(r.stdout, /src\/client\.js/);
  assert.match(r.stdout, /Cannot find module/);
  assert.ok(!r.stdout.includes('old-notes'));
  const note = JSON.parse(readFileSync(join(data, 'compact', 'g-compact.json'), 'utf8')).note;
  assert.ok(r.stdout.endsWith(note));

  const start = { session_id: 'g-compact', hook_event_name: 'SessionStart', source: 'compact' };
  const s = run('compact', start, { data, env });
  assert.equal(s.status, 0, s.stderr);
  const ctx = JSON.parse(s.stdout).hookSpecificOutput;
  assert.equal(ctx.hookEventName, 'SessionStart');
  assert.equal(ctx.additionalContext, note);

  const fresh = run('compact', { ...start, source: 'startup' }, { data, env });
  assert.equal(fresh.stdout, '');
});

test('compact in shadow prints nothing', () => {
  const r = caseRun('compact', { env: { SYSTEM_ONE_COMPACT: 'shadow' } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
});
