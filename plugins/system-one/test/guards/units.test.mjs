import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { call, result, said, user } from '../fixtures/guards/cases.mjs';

process.env.SYSTEM_ONE_DATA = mkdtempSync(join(tmpdir(), 'guards-unit-'));
delete process.env.CLAUDE_PLUGIN_DATA;
const hooks = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'hooks');
const { outputOf, trimSkip, trim, passages, screen, handler } = await import('../../hooks/post-tool.mjs');
const stop = await import('../../hooks/stop-check.mjs');
const compact = await import('../../hooks/compact.mjs');

const BIG = Array.from({ length: 1000 }, (_, i) => `log line ${i + 1}: worker heartbeat ok`).join('\n');
const found = (keep) => async () => ({ ok: true, found: true, keep, p_found: 0.9, usd: 0 });

test('importing the hooks does no work', () => {
  const data = join(mkdtempSync(join(tmpdir(), 'guards-imp-')), 'never');
  for (const f of ['post-tool.mjs', 'stop-check.mjs', 'compact.mjs']) {
    const url = pathToFileURL(join(hooks, f)).href;
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(url)})`], {
      env: { ...process.env, SYSTEM_ONE_DATA: data },
      encoding: 'utf8',
    });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, '');
  }
  assert.ok(!existsSync(data));
});

test('outputOf rebuilds each tool shape', () => {
  const bash = outputOf('Bash', { stdout: 'out', stderr: 'err', interrupted: false, isImage: false, noOutputExpected: false });
  assert.deepEqual(bash.wrap('new'), { stdout: 'new', stderr: 'err', interrupted: false, isImage: false });
  assert.equal(outputOf('Bash', { stdout: 'x', stderr: '', interrupted: true, isImage: false }), null);
  assert.equal(outputOf('Bash', { stdout: 'x', stderr: '', interrupted: false, isImage: true }), null);
  assert.deepEqual(outputOf('mcp__a__b', [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }]).wrap('t'), [{ type: 'text', text: 't' }]);
  assert.deepEqual(outputOf('mcp__a__b', { content: [{ type: 'text', text: 'a' }], isError: false }).wrap('t'), {
    content: [{ type: 'text', text: 't' }],
    isError: false,
  });
  assert.deepEqual(outputOf('mcp__a__b', { content: [{ type: 'text', text: 'a' }], structuredContent: { a: 1 }, isError: false }).wrap('t'), {
    content: [{ type: 'text', text: 't' }],
    isError: false,
  });
  assert.equal(outputOf('mcp__a__b', 'plain').wrap('t'), 't');
  assert.equal(outputOf('mcp__a__b', [{ type: 'image', data: 'x' }]), null);
  assert.equal(outputOf('WebFetch', { result: 'r', url: 'u' }).wrap('t').url, 'u');
  assert.equal(outputOf('Read', { content: 'x' }), null);
});

test('trimSkip decides skips in code', () => {
  assert.equal(trimSkip('Bash', { command: 'ls' }, 'short'), 'small');
  assert.equal(trimSkip('Bash', { command: 'cat .env.local' }, BIG), 'secret');
  assert.equal(trimSkip('Bash', { command: 'git log | head -50' }, BIG), 'narrowing');
  assert.equal(trimSkip('Bash', { command: 'rg foo src' }, BIG), 'narrowing');
  assert.equal(trimSkip('Bash', { command: 'npm test' }, BIG), null);
});

test('trim keeps head, tail and the selected lines with a footer', async () => {
  let seen;
  const select = async (a) => ((seen = a), found([[500, 505]])());
  const r = await trim({ tool_name: 'Bash', tool_input: { command: 'npm test' }, output: BIG, query: 'why did it fail', select });
  assert.equal(r.would.action, 'trim');
  assert.match(seen.query, /npm test/);
  assert.match(seen.query, /why did it fail/);
  const lines = r.text.split('\n');
  assert.match(lines.at(-1), /^\[full output: \S+, 1000 lines; kept lines 1–5, 498–507, 991–1000\]$/);
  assert.ok(r.text.includes('log line 500:'));
  assert.ok(r.text.includes('[… 492 lines omitted …]'));
  assert.ok(r.would.saving >= 0.3);
});

test('trim passes through on error, unsettled, not found and small saving', async () => {
  const base = { tool_name: 'Bash', tool_input: { command: 'npm test' }, output: BIG };
  const cases = [
    [async () => ({ ok: false, error: 'boom' }), 'error'],
    [async () => ({ ok: true, found: null, p_found: 0.5 }), 'unsettled'],
    [async () => ({ ok: true, found: false, p_found: 0.1 }), 'not_found'],
    [found([[1, 1000]]), 'small_saving'],
  ];
  for (const [select, skip] of cases) {
    const r = await trim({ ...base, select });
    assert.equal(r.text, null);
    assert.equal(r.would.skip, skip);
  }
});

test('handler live trim returns the exact Bash shape and saves the full output', async () => {
  process.env.SYSTEM_ONE_TRIM = 'live';
  try {
    const input = {
      hook_event_name: 'PostToolUse',
      session_id: 'u-bash',
      tool_name: 'Bash',
      tool_input: { command: 'npm test' },
      tool_response: { stdout: BIG, stderr: 'warn: slow', interrupted: false, isImage: false },
    };
    const r = await handler(input, { live: true, sessionId: 'u-bash', log() {} }, 'trim', { select: found([[500, 505]]) });
    assert.equal(r.action, 'replace');
    const out = r.output.hookSpecificOutput.updatedToolOutput;
    assert.deepEqual(Object.keys(out).sort(), ['interrupted', 'isImage', 'stderr', 'stdout']);
    assert.equal(out.stderr, 'warn: slow');
    const path = out.stdout.match(/\[full output: (\S+),/)[1];
    assert.equal(readFileSync(path, 'utf8'), BIG);

    process.env.SYSTEM_ONE_TRIM = 'shadow';
    const s = await handler(input, { live: false, sessionId: 'u-bash', log() {} }, 'trim', { select: found([[500, 505]]) });
    assert.equal(s.action, 'none');
    assert.equal(s.would.action, 'trim');
  } finally {
    delete process.env.SYSTEM_ONE_TRIM;
  }
});

test('passages split long text without losing any of it', () => {
  const text = 'para one.\n\n'.repeat(2000);
  const parts = passages(text);
  assert.ok(parts.length > 1 && parts.length <= 12);
  assert.equal(parts.join(''), text);
});

test('screen reports a failed ask as an error and changes nothing', async () => {
  const r = await screen({ tool_name: 'WebFetch', tool_input: { url: 'u' }, output: 'text '.repeat(100), ask: async () => ({ ok: false, error: 'down' }) });
  assert.equal(r.text, null);
  assert.equal(r.error, 'down');
  assert.equal(r.would.failed, 1);
});

test('stop picks outcome claims and skips without evidence', async () => {
  const list = stop.claims('Sure.\nAll 13 tests pass now.\nI think the design is nice and clean overall.\nThe build is green.');
  assert.deepEqual(list, ['All 13 tests pass now.', 'The build is green.']);
  const dir = mkdtempSync(join(tmpdir(), 'guards-stop-'));
  const { writeTranscript } = await import('./make-fixtures.mjs');
  const ctx = { live: true, sessionId: 'u-stop', log() {} };
  const ask = async () => assert.fail('no provider call');
  const short = writeTranscript(dir, 'short', [user('hi'), said('Done.')]);
  assert.equal((await stop.handler({ hook_event_name: 'Stop', transcript_path: short }, ctx, { ask })).would.skip, 'short');
  const long = 'I fixed the parser and all 13 tests pass now; the build is green and ready to merge today.';
  const bare = writeTranscript(dir, 'bare', [user('fix it'), said(long)]);
  assert.equal((await stop.handler({ hook_event_name: 'Stop', transcript_path: bare }, ctx, { ask })).would.skip, 'no_evidence');
});

test('compact builds candidates in code and keeps them all when Jev fails', async () => {
  const entries = [
    user('Add retry.'),
    call('a', 'TodoWrite', { todos: [{ content: 'Write retry', status: 'pending' }, { content: 'Old', status: 'completed' }] }),
    result('a', 'ok'),
    call('b', 'Edit', { file_path: 'src/x.js', old_string: 'a', new_string: 'b' }),
    result('b', 'ok'),
  ];
  const c = compact.candidates(entries);
  assert.deepEqual(c.todos, ['Write retry']);
  assert.ok(c.optional.some((i) => i.kind === 'file' && i.text === 'src/x.js'));
  assert.match(compact.renderNote(c.todos, c.optional), /^State saved before compaction[\s\S]*Open tasks:\n- Write retry[\s\S]*Files edited:\n- src\/x\.js/);

  const dir = mkdtempSync(join(tmpdir(), 'guards-cmp-'));
  const { writeTranscript } = await import('./make-fixtures.mjs');
  const r = await compact.handler(
    { hook_event_name: 'PreCompact', session_id: 'u-cmp', transcript_path: writeTranscript(dir, 't', entries) },
    { live: false, sessionId: 'u-cmp', log() {} },
    { ask: async () => ({ ok: false, error: 'down' }) },
  );
  assert.equal(r.would.jev_error, 'down');
  assert.equal(r.would.kept, r.would.candidates);
  assert.match(r.output, /src\/x\.js/);
});
