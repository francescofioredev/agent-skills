import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { findIn } from '../fixtures/tools/inputs.mjs';

const here = dirname(fileURLToPath(import.meta.url));

test('the MCP server lists seven tools and answers find_in from fixtures', () => {
  const init = { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } };
  const msgs = [init, { id: 2, method: 'tools/list' }, { id: 3, method: 'tools/call', params: { name: 'find_in', arguments: findIn.hit } }];
  const env = {
    ...process.env,
    SYSTEM_ONE_TRANSPORT: 'replay',
    SYSTEM_ONE_FIXTURES: join(here, '../fixtures/tools/providers'),
    SYSTEM_ONE_DATA: mkdtempSync(join(tmpdir(), 'so-tools-server-')),
  };
  delete env.CLAUDE_PLUGIN_DATA;
  delete env.SYSTEM_ONE_TOOLS_DIR;
  const input = `${msgs.map((m) => JSON.stringify({ jsonrpc: '2.0', ...m })).join('\n')}\n`;
  const r = spawnSync(process.execPath, [join(here, '../../server/index.mjs')], { input, env, encoding: 'utf8', timeout: 20000 });
  assert.equal(r.status, 0, r.stderr);
  const out = Object.fromEntries(r.stdout.trim().split('\n').map((l) => JSON.parse(l)).map((m) => [m.id, m]));
  const names = out[2].result.tools.map((t) => t.name).sort();
  assert.deepEqual(names, ['compare_screens', 'extract', 'find_in', 'forecast', 'judge', 'rerank', 'verify_quote']);
  assert.notEqual(out[3].result.isError, true, out[3].result.content[0].text);
  assert.equal(JSON.parse(out[3].result.content[0].text).verdict, 'found');
});
