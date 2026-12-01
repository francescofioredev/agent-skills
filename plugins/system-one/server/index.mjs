import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dataDir } from '../lib/config.mjs';
import { alwaysLoad, loadingMode } from './loading.mjs';

const VERSION = (() => {
  try { return JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../.claude-plugin/plugin.json'), 'utf8')).version; } catch { return '0.0.0'; }
})();
const toolsDir = process.env.SYSTEM_ONE_TOOLS_DIR || join(dirname(fileURLToPath(import.meta.url)), 'tools');
const err = (...a) => process.stderr.write(`[system-one] ${a.join(' ')}\n`);

async function loadTools() {
  const tools = new Map();
  let files = [];
  try {
    files = readdirSync(toolsDir).filter((f) => f.endsWith('.mjs')).sort();
  } catch {}
  for (const f of files) {
    try {
      const mod = await import(pathToFileURL(join(toolsDir, f)).href);
      const t = mod.default ?? mod;
      if (t?.name && typeof t.handler === 'function') tools.set(t.name, t);
      else err('skip', f, 'no name or handler');
    } catch (e) {
      err('load', f, e?.message || e);
    }
  }
  return tools;
}

function toContent(r) {
  if (r && Array.isArray(r.content)) return r;
  if (r && r.ok === false) return { content: [{ type: 'text', text: String(r.error || 'error') }], isError: true };
  const text = typeof r === 'string' ? r : JSON.stringify(r ?? null);
  return { content: [{ type: 'text', text }] };
}

const tools = await loadTools();
const send = (msg) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...msg })}\n`);

async function handle(msg) {
  const { id, method, params } = msg;
  const reply = id !== undefined && id !== null;
  switch (method) {
    case 'initialize':
      return send({
        id,
        result: {
          protocolVersion: params?.protocolVersion || '2025-06-18',
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'system-one', version: VERSION },
        },
      });
    case 'notifications/initialized':
      return;
    case 'ping':
      return reply && send({ id, result: {} });
    case 'tools/list': {
      const mode = loadingMode();
      return send({
        id,
        result: {
          tools: [...tools.values()].map(({ name, description, inputSchema }) => ({
            name,
            description,
            inputSchema: inputSchema || { type: 'object' },
            ...(alwaysLoad(name, mode) && { _meta: { 'anthropic/alwaysLoad': true } }),
          })),
        },
      });
    }
    case 'tools/call': {
      const tool = tools.get(params?.name);
      if (!tool) return send({ id, error: { code: -32602, message: `unknown tool: ${params?.name}` } });
      let result;
      try {
        result = toContent(await tool.handler(params?.arguments ?? {}, { feature: tool.name, dataDir: dataDir() }));
      } catch (e) {
        err('tool', tool.name, e?.message || e);
        result = { content: [{ type: 'text', text: `${tool.name}: ${e?.message || e}` }], isError: true };
      }
      return send({ id, result });
    }
    default:
      if (reply) send({ id, error: { code: -32601, message: `method not found: ${method}` } });
  }
}

const pending = new Set();
const rl = createInterface({ input: process.stdin });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return send({ id: null, error: { code: -32700, message: 'parse error' } });
  }
  const p = handle(msg).catch((e) => err('handle', e?.message || e));
  pending.add(p);
  p.finally(() => pending.delete(p));
});
rl.on('close', async () => {
  await Promise.all(pending);
  process.exit(0);
});
