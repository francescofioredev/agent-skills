#!/usr/bin/env node
// Bench PreToolUse guard: Chrome opens only the run's localhost origin. No local imports: the bench copies this file alone.
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PREFIX = /^mcp__claude-in-chrome__/;
const NAVS = new Set(['navigate', 'tabs_create_mcp']);
export const GUARDED = ['navigate', 'tabs_create_mcp', 'browser_batch'];

// Both spellings of the run's port; throws on anything but http on localhost or 127.0.0.1 with a port.
export function allowedOrigins(origin) {
  const u = new URL(origin);
  if (u.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(u.hostname) || !u.port) throw new Error(`not a localhost origin: ${origin}`);
  return [`http://localhost:${u.port}`, `http://127.0.0.1:${u.port}`];
}

export function urlAllowed(url, origins) {
  if (typeof url !== 'string') return false;
  try { return origins.includes(new URL(url).origin); } catch { return false; }
}

function check(name, input, origins) {
  if (name === 'browser_batch') {
    if (!Array.isArray(input?.actions)) return 'browser_batch without an actions list';
    for (const a of input.actions) {
      const why = check(String(a?.name ?? '').replace(PREFIX, ''), a?.input, origins);
      if (why) return why;
    }
    return null;
  }
  if (!NAVS.has(name)) return null;
  // An empty new tab opens nothing.
  if (name === 'tabs_create_mcp' && input?.url == null) return null;
  return urlAllowed(input?.url, origins) ? null : `${name} to ${JSON.stringify(input?.url)} is outside ${origins[0]}/`;
}

// null allows the call; a string is the reason to deny it.
export function decide(hookInput, origin) {
  const origins = allowedOrigins(origin);
  const name = String(hookInput?.tool_name ?? '').replace(PREFIX, '');
  if (!GUARDED.includes(name)) return `unexpected tool ${JSON.stringify(hookInput?.tool_name)}`;
  return check(name, hookInput.tool_input, origins);
}

export const denial = (reason) => ({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `bench guard: ${reason}` } });

function main() {
  let reason;
  try {
    reason = decide(JSON.parse(readFileSync(0, 'utf8')), process.argv[2]);
  } catch (e) {
    reason = `could not check the call (${e.message})`;
  }
  if (reason != null) process.stdout.write(`${JSON.stringify(denial(reason))}\n`);
}

const self = (() => { try { return realpathSync(process.argv[1] ?? ''); } catch { return ''; } })();
if (self === fileURLToPath(import.meta.url)) main();
