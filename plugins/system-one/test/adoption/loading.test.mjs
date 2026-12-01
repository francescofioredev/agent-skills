import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import extract, { MAX_MEDIA } from '../../server/tools/extract.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
const ALL = ['compare_screens', 'extract', 'find_in', 'forecast', 'judge', 'rerank', 'verify_quote'];
const CORE = ['extract', 'find_in', 'judge', 'rerank', 'verify_quote'];
const MAX_WORDS = 60;

function listTools(toolLoading) {
  const env = { ...process.env, SYSTEM_ONE_TRANSPORT: 'replay', SYSTEM_ONE_DATA: mkdtempSync(join(tmpdir(), 'so-adoption-')) };
  delete env.CLAUDE_PLUGIN_DATA;
  delete env.SYSTEM_ONE_TOOLS_DIR;
  delete env.CLAUDE_PLUGIN_OPTION_TOOL_LOADING;
  if (toolLoading !== undefined) env.CLAUDE_PLUGIN_OPTION_TOOL_LOADING = toolLoading;
  const init = { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } };
  const input = `${[init, { id: 2, method: 'tools/list' }].map((m) => JSON.stringify({ jsonrpc: '2.0', ...m })).join('\n')}\n`;
  const r = spawnSync(process.execPath, [join(root, 'server/index.mjs')], { input, env, encoding: 'utf8', timeout: 20000 });
  assert.equal(r.status, 0, r.stderr);
  const list = r.stdout.trim().split('\n').map((l) => JSON.parse(l)).find((m) => m.id === 2);
  return list.result.tools;
}

const loaded = (tools) => tools.filter((t) => t._meta?.['anthropic/alwaysLoad'] === true).map((t) => t.name).sort();

test('core mode loads the five core tools up front and defers compare_screens and forecast', () => {
  const tools = listTools('core');
  assert.deepEqual(tools.map((t) => t.name).sort(), ALL);
  assert.deepEqual(loaded(tools), CORE);
  for (const t of tools.filter((x) => !CORE.includes(x.name))) assert.equal(t._meta, undefined, t.name);
});

test('always mode loads all seven tools and deferred mode none', () => {
  assert.deepEqual(loaded(listTools('always')), ALL);
  assert.deepEqual(loaded(listTools('deferred')), []);
});

test('an unset, empty or unknown tool_loading falls back to core', () => {
  for (const v of [undefined, '', 'default', 'everything', ' Always ']) {
    const want = v === ' Always ' ? ALL : CORE;
    assert.deepEqual(loaded(listTools(v)), want, String(v));
  }
});

test('every tool description starts with "Use" and stays under the word cap', () => {
  for (const t of listTools('core')) {
    assert.match(t.description, /^Use /, t.name);
    const words = t.description.split(/\s+/).length;
    assert.ok(words <= MAX_WORDS, `${t.name}: ${words} words`);
  }
});

test('the manifest offers tool_loading with default core and the server receives it', () => {
  const manifest = JSON.parse(readFileSync(join(root, '.claude-plugin/plugin.json'), 'utf8'));
  const opt = manifest.userConfig.tool_loading;
  assert.equal(opt.default, 'core');
  assert.deepEqual([...opt.options].sort(), ['always', 'core', 'deferred']);
  const mcp = JSON.parse(readFileSync(join(root, '.mcp.json'), 'utf8'));
  assert.equal(mcp.mcpServers['system-one'].env.CLAUDE_PLUGIN_OPTION_TOOL_LOADING, '${user_config.tool_loading}');
});

test('the extract description states the media cap the code enforces', () => {
  assert.match(extract.description, new RegExp(`At most ${MAX_MEDIA} PDF pages plus images`));
});

test('the server reports the manifest version', () => {
  const manifest = JSON.parse(readFileSync(join(root, '.claude-plugin/plugin.json'), 'utf8'));
  const env = { ...process.env, SYSTEM_ONE_TRANSPORT: 'replay', SYSTEM_ONE_DATA: mkdtempSync(join(tmpdir(), 'so-version-')) };
  delete env.CLAUDE_PLUGIN_DATA;
  const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } };
  const r = spawnSync(process.execPath, [join(root, 'server/index.mjs')], { input: `${JSON.stringify(init)}\n`, env, encoding: 'utf8', timeout: 20000 });
  assert.equal(JSON.parse(r.stdout.trim().split('\n')[0]).result.serverInfo.version, manifest.version);
});
