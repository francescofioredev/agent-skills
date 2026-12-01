import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

const NOISE = ['[SYSTEM NOTIFICATION', '<task-notification', '<system-reminder', 'Another Claude session', '<command-', 'Caveat:',
  '<local-command', '[Request interrupted', 'This session is being continued', '<bash-', 'Base directory for this skill', '<user-prompt-submit-hook'];

export const slug = (cwd) => cwd.replace(/[^A-Za-z0-9]/g, '-');

export const defaultRoot = (env = process.env) => path.join(env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');

// Only the standard location, unless roots are given (--projects-root).
export function projectRoots(given = [], env = process.env) {
  const roots = given.length ? given.map((r) => path.resolve(r)) : [defaultRoot(env)];
  return roots.filter((r) => fs.existsSync(r));
}

// One entry per real file across roots, deduped by realpath.
export function listTranscripts(workspaces, roots = projectRoots()) {
  const seen = new Set();
  const out = [];
  for (const cwd of workspaces) {
    const workspace = path.basename(cwd);
    for (const root of roots) {
      const dir = path.join(root, slug(cwd));
      if (!fs.existsSync(dir)) continue;
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.isFile() && e.name.endsWith('.jsonl')) add(path.join(dir, e.name), 'main', e.name.slice(0, -6));
        if (e.isDirectory()) {
          const sub = path.join(dir, e.name, 'subagents');
          if (!fs.existsSync(sub)) continue;
          for (const f of fs.readdirSync(sub)) if (f.endsWith('.jsonl')) add(path.join(sub, f), 'subagent', `${e.name}/${f.slice(0, -6)}`);
        }
      }
    }
    function add(file, kind, session) {
      const real = fs.realpathSync(file);
      if (seen.has(real)) return;
      seen.add(real);
      out.push({ file: real, workspace, cwd, kind, session });
    }
  }
  return out;
}

const WANTED = /"type":"(user|assistant)"/;

export async function* readEntries(file) {
  const rl = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line || !WANTED.test(line.slice(0, 400)) && !WANTED.test(line)) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.type === 'user' || o.type === 'assistant') yield o;
  }
}

export const blocks = (o) => {
  const c = o.message?.content;
  if (Array.isArray(c)) return c.filter((b) => b && typeof b === 'object');
  if (typeof c === 'string') return [{ type: 'text', text: c }];
  return [];
};

// The text a person (or a launching agent) typed, or null for tool results, meta lines and notifications.
export function promptText(o) {
  if (o.type !== 'user' || o.isMeta || o.isCompactSummary || o.isVisibleInTranscriptOnly) return null;
  const bs = blocks(o);
  if (bs.some((b) => b.type === 'tool_result')) return null;
  const text = bs.filter((b) => b.type === 'text').map((b) => b.text || '').join('\n').trim();
  if (!text || NOISE.some((n) => text.startsWith(n)) || text.includes('<task-notification')) return null;
  return text;
}

export function resultText(b) {
  if (typeof b.content === 'string') return b.content;
  if (Array.isArray(b.content)) return b.content.map((x) => (x?.type === 'text' ? x.text || '' : '')).join('');
  return '';
}

export function mcpServer(name) {
  const m = /^mcp__(.+?)__/.exec(name);
  return m ? m[1] : null;
}
