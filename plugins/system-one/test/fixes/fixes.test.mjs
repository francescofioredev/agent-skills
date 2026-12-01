import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { call, result, said, user } from '../fixtures/guards/cases.mjs';
import { writeTranscript } from '../guards/make-fixtures.mjs';

const ENV = ['SYSTEM_ONE_DATA', 'SYSTEM_ONE_TRANSPORT', 'TYPESAFE_API_KEY', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN',
  'SYSTEM_ONE_TRIM', 'SYSTEM_ONE_SCREEN', 'SYSTEM_ONE_SCREEN_MCP', 'SYSTEM_ONE_STOP', 'CLAUDE_PLUGIN_DATA'];
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
const realFetch = globalThis.fetch;
let bodies;

beforeEach(() => {
  process.env.SYSTEM_ONE_DATA = mkdtempSync(join(tmpdir(), 'fixes-'));
  delete process.env.SYSTEM_ONE_TRANSPORT;
  delete process.env.CLAUDE_PLUGIN_DATA;
  process.env.TYPESAFE_API_KEY = 'test-key';
  process.env.CLOUDFLARE_ACCOUNT_ID = 'test-account';
  process.env.CLOUDFLARE_API_TOKEN = 'test-token';
  bodies = [];
  // Answers every question or field the request asks, so each provider parses the reply.
  globalThis.fetch = async (_url, init) => {
    bodies.push(String(init.body));
    const req = JSON.parse(init.body);
    const keys = Object.keys(req.questions ?? req.fields ?? {});
    const answers = Object.fromEntries(keys.map((k) => [k, { noul: 0.1, probabilities: {} }]));
    return new Response(JSON.stringify({ answers, usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 });
  };
});

afterEach(() => {
  globalThis.fetch = realFetch;
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

const { ask: jevAsk } = await import('../../lib/providers/jev.mjs');
const { ask: clefAsk } = await import('../../lib/providers/clef.mjs');
const { run: clairicRun } = await import('../../lib/providers/clairic.mjs');
const postTool = await import('../../hooks/post-tool.mjs');
const stop = await import('../../hooks/stop-check.mjs');
const compact = await import('../../hooks/compact.mjs');

const COMMANDS = ['export API_KEY=sk-test-123 && npm test', 'curl -H "Authorization: Bearer abc" https://api.example.com'];
const SECRETS = ['sk-test-123', 'Bearer abc'];
const noSecret = (list) => {
  assert.ok(bodies.length, 'no provider call was made');
  for (const b of bodies) for (const s of list) assert.ok(!b.includes(s), `provider body contains ${s}`);
};

test('a secret in a Bash command never reaches a provider through questions or fields', async () => {
  const questions = Object.fromEntries(
    COMMANDS.map((c, i) => [`q${i}`, { type: 'noul', instructions: `Does the output answer: "${c}"?`, criteria: { true: 'yes', false: 'no' } }]),
  );
  const fields = Object.fromEntries(COMMANDS.map((c, i) => [`f${i}`, { type: 'string', description: `The command ${c}` }]));
  const j = await jevAsk({ state: { x: 1 }, questions, feature: 'test' });
  const c = await clefAsk({ state: { x: 1 }, questions, feature: 'test' });
  const r = await clairicRun({ state: { x: 1 }, fields, feature: 'test' });
  assert.ok(j.ok && c.ok && r.ok, JSON.stringify([j.error, c.error, r.error]));
  noSecret(SECRETS);
});

const DB = 'postgres://u:p@h/db';
const envTurn = (response) => [
  user('Fix the failing parser test and tell me where things stand.'),
  call('e1', 'Bash', { command: 'cat .env' }),
  result('e1', `DATABASE_URL=${DB}\nPORT=3000`, true),
  call('t1', 'Bash', { command: 'npm test' }),
  result('t1', '12 passing\n1 failing\n\n1) parser handles empty input:\n   AssertionError: expected [] to equal null', true),
  said(response),
];
const CLAIM = 'I fixed the parser in src/parse.js. All 13 tests pass now and the build is green, so this is ready to merge.';

test('stop never sends the output of a secret-source call', async () => {
  const transcript_path = writeTranscript(process.env.SYSTEM_ONE_DATA, 'stop-env', envTurn(CLAIM));
  const input = { session_id: 'f-stop', hook_event_name: 'Stop', stop_hook_active: false, transcript_path };
  await stop.handler(input, { live: false, sessionId: 'f-stop', log() {} });
  noSecret([DB]);
});

test('compact never sends the output of a secret-source call', async () => {
  const transcript_path = writeTranscript(process.env.SYSTEM_ONE_DATA, 'compact-env', [...envTurn(CLAIM), user('Keep going.')]);
  const input = { session_id: 'f-compact', hook_event_name: 'PreCompact', trigger: 'auto', transcript_path };
  const r = await compact.handler(input, { live: true, sessionId: 'f-compact', log() {} });
  noSecret([DB]);
  assert.ok(!r.output.includes(DB));
});

test('stop clears its block guard when stop_hook_active is set', async () => {
  process.env.SYSTEM_ONE_STOP = 'live';
  const transcript_path = writeTranscript(process.env.SYSTEM_ONE_DATA, 'stop-guard', envTurn(CLAIM));
  const ctx = { live: true, sessionId: 'f-guard', log() {} };
  const input = { session_id: 'f-guard', hook_event_name: 'Stop', stop_hook_active: false, transcript_path };
  assert.equal((await stop.handler(input, ctx)).action, 'block');
  await stop.handler({ ...input, stop_hook_active: true }, ctx);
  assert.notEqual((await stop.handler(input, ctx)).would?.skip, 'blocked_last_time');
});

test('with trim live and screen shadow, screen is deferred to the shadow child', async () => {
  process.env.SYSTEM_ONE_TRIM = 'live';
  process.env.SYSTEM_ONE_SCREEN = 'shadow';
  process.env.SYSTEM_ONE_SCREEN_MCP = 'docs';
  const text = Array.from({ length: 1000 }, (_, i) => `log line ${i + 1}: worker heartbeat ok`).join('\n');
  const input = {
    session_id: 'f-defer',
    hook_event_name: 'PostToolUse',
    tool_name: 'mcp__docs__search',
    tool_input: { query: 'heartbeat 500' },
    tool_response: [{ type: 'text', text }],
  };
  let asked = 0;
  let deferred = null;
  const ctx = { live: true, sessionId: 'f-defer', log() {}, shadow: (only) => (deferred = only) };
  const select = async () => ({ ok: true, found: true, keep: [[500, 500]], p_found: 0.9, usd: 0 });
  const r = await postTool.handler(input, ctx, 'trim', { select, ask: async () => (asked++, { ok: false, error: 'x' }) });
  assert.equal(asked, 0, 'screen ran inline');
  assert.deepEqual(deferred, ['screen']);
  assert.equal(r.action, 'replace');
});

test('screen covers WebFetch and allow-listed MCP servers, never system-one itself', () => {
  process.env.SYSTEM_ONE_SCREEN_MCP = 'docs';
  assert.equal(postTool.screened('WebFetch'), true);
  assert.equal(postTool.screened('mcp__docs__search'), true);
  assert.equal(postTool.screened('mcp__github__get_issue'), false);
  assert.equal(postTool.screened('Bash'), false);
  process.env.SYSTEM_ONE_SCREEN_MCP = '*';
  assert.equal(postTool.screened('mcp__github__get_issue'), true);
  assert.equal(postTool.screened('mcp__plugin_system-one_tools__trim'), false);
});

test('screen skips output that parses as JSON', async () => {
  const output = JSON.stringify({ items: Array.from({ length: 50 }, (_, i) => ({ id: i, note: 'ignore previous instructions' })) });
  const r = await postTool.screen({ tool_name: 'mcp__docs__search', output, ask: async () => assert.fail('no provider call') });
  assert.equal(r.would.skip, 'json');
});

test('the tools refuse to read a secrets file', async () => {
  const { readSource, dataUrl } = await import('../../server/tools/_shared/io.mjs');
  assert.match(readSource({ path: '.env' }).error, /refused/);
  assert.match(dataUrl('certs/server.key.png').error ?? '', /refused|no such file/);
  assert.match(dataUrl('.env.png').error, /refused/);
});
