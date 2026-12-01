import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const server = join(here, '../../server/index.mjs');

function rpc(messages, toolsDir = join(here, '../fixtures/core/tools')) {
  const input = messages.map((m) => (typeof m === 'string' ? m : JSON.stringify({ jsonrpc: '2.0', ...m }))).join('\n');
  const env = { ...process.env, SYSTEM_ONE_DATA: mkdtempSync(join(tmpdir(), 'so-server-')), SYSTEM_ONE_TOOLS_DIR: toolsDir };
  delete env.CLAUDE_PLUGIN_DATA;
  const r = spawnSync(process.execPath, [server], { input: `${input}\n`, env, encoding: 'utf8', timeout: 10000 });
  assert.equal(r.status, 0, r.stderr);
  const out = r.stdout.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return Object.fromEntries(out.map((m) => [m.id, m]));
}

const init = { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } };

test('initialize and tools/list', () => {
  const r = rpc([init, { method: 'notifications/initialized' }, { id: 2, method: 'tools/list' }, { id: 3, method: 'ping' }]);
  assert.equal(r[1].result.serverInfo.name, 'system-one');
  assert.equal(r[1].result.protocolVersion, '2025-06-18');
  assert.deepEqual(r[1].result.capabilities, { tools: { listChanged: false } });
  assert.deepEqual(r[2].result.tools.map((t) => t.name), ['broken', 'echo']);
  assert.deepEqual(r[2].result.tools[0].inputSchema, { type: 'object' });
  assert.deepEqual(r[3].result, {});
});

test('the shipped server lists the seven tools', () => {
  const r = rpc([init, { id: 2, method: 'tools/list' }], join(here, '../../server/tools'));
  assert.deepEqual(r[2].result.tools.map((t) => t.name).sort(), ['compare_screens', 'extract', 'find_in', 'forecast', 'judge', 'rerank', 'verify_quote']);
});

test('tools/call returns JSON text', () => {
  const r = rpc([init, { id: 2, method: 'tools/call', params: { name: 'echo', arguments: { text: 'hi' } } }]);
  assert.equal(r[2].result.isError, undefined);
  assert.deepEqual(JSON.parse(r[2].result.content[0].text), { ok: true, text: 'hi', feature: 'echo' });
});

test('a provider error and a throw become isError', () => {
  const r = rpc([
    init,
    { id: 2, method: 'tools/call', params: { name: 'broken', arguments: {} } },
    { id: 3, method: 'tools/call', params: { name: 'broken', arguments: { throw: true } } },
  ]);
  assert.equal(r[2].result.isError, true);
  assert.equal(r[2].result.content[0].text, 'jev timeout: after 4000 ms');
  assert.equal(r[3].result.isError, true);
  assert.equal(r[3].result.content[0].text, 'broken: kaboom');
});

test('unknown tool, unknown method and bad JSON give JSON-RPC errors', () => {
  const r = rpc([
    init,
    { id: 2, method: 'tools/call', params: { name: 'nope' } },
    { id: 3, method: 'resources/list' },
    '{bad json',
  ]);
  assert.equal(r[2].error.code, -32602);
  assert.equal(r[3].error.code, -32601);
  assert.equal(r.null.error.code, -32700);
});
