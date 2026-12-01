import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// Same resolution as lib/config.mjs dataDir(), kept local so eval runs without core loaded.
export const dataDir = () => process.env.CLAUDE_PLUGIN_DATA || process.env.SYSTEM_ONE_DATA || path.join(os.homedir(), '.local', 'share', 'system-one', 'data');

export function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  const out = [];
  for (const l of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!l.trim()) continue;
    try { out.push(JSON.parse(l)); } catch { /* a torn last line from a concurrent append */ }
  }
  return out;
}

export function percentile(values, p) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
}

export const round = (x, d = 4) => (x == null || Number.isNaN(x) ? null : Math.round(x * 10 ** d) / 10 ** d);
export const share = (n, d) => (d ? round(n / d) : null);

export function args(argv, spec) {
  const out = { ...spec };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i].replace(/^--/, '');
    if (!(k in spec)) throw new Error(`unknown flag --${k}`);
    out[k] = typeof spec[k] === 'boolean' ? true : argv[++i];
  }
  return out;
}

// Provider calls logged under <dataDir> between two instants.
export function callsBetween(dir, from, to) {
  if (!fs.existsSync(dir)) return [];
  const days = new Set();
  for (let t = new Date(from); t <= new Date(to.getTime() + 864e5); t = new Date(t.getTime() + 864e5)) days.add(t.toISOString().slice(0, 10));
  return [...days].flatMap((d) => readJsonl(path.join(dir, `calls-${d}.jsonl`)))
    .filter((c) => { const t = Date.parse(c.ts); return t >= from.getTime() && t <= to.getTime(); });
}

export async function loadImpl(p) {
  return import(pathToFileURL(path.resolve(p)).href);
}

export function writeRun(evalDir, name, report, rows) {
  const dir = path.join(evalDir, 'runs');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(dir, `${name}-${stamp}.jsonl`);
  fs.writeFileSync(file, [JSON.stringify({ report }), ...rows.map((r) => JSON.stringify(r))].join('\n') + '\n');
  return file;
}

export const isMain = (url) => url === pathToFileURL(process.argv[1] || '').href;
