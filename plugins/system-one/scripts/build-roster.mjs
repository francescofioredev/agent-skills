#!/usr/bin/env node
// Writes <dataDir>/roster.json: installed skills and MCP servers per cwd, from frontmatter and config only.
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { allow } from '../lib/budget.mjs';
import { dataDir, mode } from '../lib/config.mjs';
import { categorize } from '../lib/questions/router.mjs';

const FRONTMATTER_BYTES = 16384;
const TRANSCRIPTS = 8;
const TRANSCRIPT_TAIL = 1 << 20;
const TOOLS_SHOWN = 12;

export const configDir = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
const claudeJson = () => (process.env.CLAUDE_CONFIG_DIR ? join(configDir(), '.claude.json') : join(homedir(), '.claude.json'));
export const rosterFile = (dir = dataDir()) => join(dir, 'roster.json');

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function dirs(path) {
  try {
    return readdirSync(path).filter((n) => !n.startsWith('.') && statSync(join(path, n)).isDirectory());
  } catch {
    return [];
  }
}

function head(file, bytes) {
  let fd;
  try {
    fd = openSync(file, 'r');
    const buf = Buffer.alloc(bytes);
    const n = readSync(fd, buf, 0, bytes, 0);
    return buf.subarray(0, n).toString('utf8');
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

function tail(file, bytes) {
  let fd;
  try {
    const size = statSync(file).size;
    fd = openSync(file, 'r');
    const len = Math.min(size, bytes);
    const buf = Buffer.alloc(len);
    readSync(fd, buf, 0, len, size - len);
    return buf.toString('utf8');
  } catch {
    return '';
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

const unquote = (v) => {
  const t = v.trim();
  if (t.length > 1 && (t[0] === '"' || t[0] === "'") && t.at(-1) === t[0]) {
    const inner = t.slice(1, -1);
    return t[0] === "'" ? inner.replace(/''/g, "'") : inner.replace(/\\"/g, '"');
  }
  return t;
};

// Minimal YAML for the two keys we need: plain, quoted, and block scalars.
export function frontmatter(raw) {
  const text = raw?.replace(/\r\n?/g, '\n');
  if (!text?.startsWith('---')) return null;
  const end = text.indexOf('\n---', 3);
  if (end === -1) return null;
  const lines = text.slice(text.indexOf('\n') + 1, end).split('\n');
  const out = {};
  for (let i = 0; i < lines.length; i++) {
    const m = /^(name|description):\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    let v = m[2];
    if (/^[>|][-+]?\s*$/.test(v) || v === '') {
      const block = [];
      while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || lines[i + 1].trim() === '')) block.push(lines[++i].trim());
      v = block.join(v.startsWith('|') ? '\n' : ' ');
    }
    out[m[1]] = unquote(v).trim();
  }
  return out;
}

function skillsIn(root, prefix = '') {
  const out = [];
  for (const d of dirs(root)) {
    const fm = frontmatter(head(join(root, d, 'SKILL.md'), FRONTMATTER_BYTES));
    if (!fm) continue;
    const name = fm.name || d;
    out.push({ name: prefix ? `${prefix}:${name}` : name, kind: 'skill', description: fm.description || '' });
  }
  return out;
}

// cwd and its ancestors up to the repo root or home.
function projectDirs(cwd) {
  const out = [];
  const home = homedir();
  let d = resolve(cwd);
  for (;;) {
    out.push(d);
    if (d === home || existsSync(join(d, '.git')) || dirname(d) === d) break;
    d = dirname(d);
  }
  return out;
}

function enabledPlugins(cwd) {
  const on = {};
  const files = [join(configDir(), 'settings.json'), ...projectDirs(cwd).flatMap((d) => [join(d, '.claude', 'settings.json'), join(d, '.claude', 'settings.local.json')])];
  for (const f of files) Object.assign(on, readJson(f)?.enabledPlugins || {});
  return Object.entries(on).filter(([, v]) => v).map(([k]) => k);
}

function plugins(cwd) {
  const installed = readJson(join(configDir(), 'plugins', 'installed_plugins.json'))?.plugins || {};
  const out = [];
  for (const key of enabledPlugins(cwd)) {
    const entries = installed[key] || [];
    const entry = entries.find((e) => e.scope !== 'project' || resolve(e.projectPath || '') === resolve(cwd)) || entries[0];
    if (entry?.installPath) out.push({ name: key.split('@')[0], path: entry.installPath });
  }
  return out;
}

function mcpNames(obj) {
  return Object.keys(obj?.mcpServers || {});
}

const slug = (cwd) => resolve(cwd).replace(/[^A-Za-z0-9]/g, '-');

function newest(dir, n) {
  try {
    return readdirSync(dir)
      .filter((f) => f.endsWith('.jsonl'))
      .map((f) => ({ f: join(dir, f), t: statSync(join(dir, f)).mtimeMs }))
      .sort((a, b) => b.t - a.t)
      .slice(0, n)
      .map((x) => x.f);
  } catch {
    return [];
  }
}

// Server -> tool names seen in recent transcripts; only names are kept.
function seenTools(files, accept) {
  const out = {};
  const re = /mcp__([A-Za-z0-9_-]+?)__([A-Za-z0-9_-]+)/g;
  for (const f of files) {
    for (const m of tail(f, TRANSCRIPT_TAIL).matchAll(re)) {
      if (!accept(m[1])) continue;
      (out[m[1]] ||= new Set()).add(m[2]);
    }
  }
  return out;
}

const accountWide = (s) => s.startsWith('claude_ai_') || s === 'claude-in-chrome';

function mcpDescription(server, tools) {
  const label = server.startsWith('claude_ai_') ? `claude.ai connector ${server.slice(10).replace(/_/g, ' ')}` : `MCP server ${server}`;
  const list = [...(tools || [])].sort().slice(0, TOOLS_SHOWN);
  return list.length ? `${label}. Tools: ${list.join(', ')}.` : `${label}.`;
}

export function buildFor(cwd) {
  const pdirs = projectDirs(cwd);
  const entries = [];
  for (const d of pdirs) entries.push(...skillsIn(join(d, '.claude', 'skills')));
  const userSkills = join(configDir(), 'skills');
  entries.push(...skillsIn(userSkills));
  for (const b of dirs(join(userSkills, 'synced'))) entries.push(...skillsIn(join(userSkills, 'synced', b), 'anthropic-skills'));
  const plug = plugins(cwd);
  for (const p of plug) entries.push(...skillsIn(join(p.path, 'skills'), p.name));

  const servers = new Set();
  const cj = readJson(claudeJson());
  mcpNames(cj).forEach((s) => servers.add(s));
  for (const d of pdirs) {
    mcpNames(cj?.projects?.[d]).forEach((s) => servers.add(s));
    mcpNames(readJson(join(d, '.mcp.json'))).forEach((s) => servers.add(s));
  }
  for (const p of plug) mcpNames(readJson(join(p.path, '.mcp.json'))).forEach((s) => servers.add(`plugin_${p.name}_${s}`));

  const projects = join(configDir(), 'projects');
  const local = seenTools(newest(join(projects, slug(cwd)), TRANSCRIPTS), () => true);
  const global = seenTools(
    dirs(projects).flatMap((d) => newest(join(projects, d), 1)).map((f) => ({ f, t: statSync(f).mtimeMs })).sort((a, b) => b.t - a.t).slice(0, TRANSCRIPTS).map((x) => x.f),
    accountWide,
  );
  const tools = { ...global };
  for (const [s, set] of Object.entries(local)) tools[s] = new Set([...(tools[s] || []), ...set]);
  Object.keys(tools).forEach((s) => servers.add(s));
  for (const s of [...servers].sort()) entries.push({ name: `mcp:${s}`, kind: 'mcp', description: mcpDescription(s, tools[s]) });

  const seen = new Set();
  return entries.filter((e) => !seen.has(e.name) && seen.add(e.name));
}

export const categoriesFile = (file) => join(dirname(file), 'roster-categories.json');

function writeAtomic(file, obj) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(obj)}\n`);
  renameSync(tmp, file);
}

// Categories come from a cache keyed by name and description; only new entries cost a call.
export async function writeRoster(cwds, file = rosterFile(), { classify = mode('router') !== 'off' } = {}) {
  const cur = readJson(file) || {};
  const built = cur._built || {};
  const fresh = {};
  for (const cwd of cwds) fresh[resolve(cwd)] = buildFor(resolve(cwd));
  if (classify) {
    const cacheFile = categoriesFile(file);
    const cache = readJson(cacheFile) || {};
    const before = Object.keys(cache).length;
    try {
      await categorize(Object.values(fresh).flat(), { cache, allow: () => allow('router') });
    } catch {}
    if (Object.keys(cache).length !== before) writeAtomic(cacheFile, cache);
  }
  for (const [key, entries] of Object.entries(fresh)) {
    cur[key] = entries;
    built[key] = new Date().toISOString();
  }
  cur._built = built;
  writeAtomic(file, cur);
  return cur;
}

async function main(argv) {
  const cwds = [];
  let out = rosterFile();
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--cwd') cwds.push(argv[++i]);
    else if (argv[i] === '--out') out = argv[++i];
    else {
      console.error('usage: build-roster.mjs [--cwd <dir>]... [--out <file>]');
      process.exit(2);
    }
  }
  if (!cwds.length) cwds.push(process.cwd());
  const r = await writeRoster(cwds, out);
  for (const c of cwds) console.log(`${r[resolve(c)].length} entries for ${resolve(c)}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main(process.argv.slice(2));
