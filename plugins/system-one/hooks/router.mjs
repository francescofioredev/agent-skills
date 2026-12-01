import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runHook } from '../lib/hook.mjs';
import { skipReason, suggest } from '../lib/questions/router.mjs';

export { suggest };

const ROSTER_TTL_MS = 24 * 3600 * 1000;
const REFRESH_DEBOUNCE_MS = 10 * 60 * 1000;
const builder = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'build-roster.mjs');

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

// Never builds inline: a detached child rebuilds, debounced per cwd by a marker file.
function refresh(dataDir, cwd) {
  const marker = join(dataDir, `roster.refresh.${createHash('sha256').update(cwd).digest('hex').slice(0, 12)}`);
  try {
    if (Date.now() - statSync(marker).mtimeMs < REFRESH_DEBOUNCE_MS) return false;
  } catch {}
  writeFileSync(marker, cwd);
  const child = spawn(process.execPath, [builder, '--cwd', cwd], { detached: true, stdio: 'ignore', env: process.env });
  child.on('error', () => {});
  child.unref();
  return true;
}

export function loadRoster(dataDir, cwd) {
  const file = readJson(join(dataDir, 'roster.json'));
  const roster = file?.[cwd];
  const built = Date.parse(file?._built?.[cwd] ?? '');
  const stale = !Array.isArray(roster) || !(Date.now() - built < ROSTER_TTL_MS);
  return { roster: Array.isArray(roster) ? roster : null, stale };
}

export async function handle(input, ctx) {
  const skip = skipReason(input.prompt);
  if (skip) return { action: 'none', would: { action: 'none', skip } };
  const cwd = resolve(input.cwd || process.cwd());
  const { roster, stale } = loadRoster(ctx.dataDir, cwd);
  if (stale) ctx.log({ roster_refresh: refresh(ctx.dataDir, cwd) });
  if (!roster) return { action: 'none', would: { action: 'none', skip: 'no roster' } };
  ctx.log({ roster_size: roster.length });

  const r = await suggest({ prompt: input.prompt, roster, sessionId: ctx.sessionId, budget: ctx.budget });
  const action = r.picks.length ? 'inject' : 'none';
  const would = { action, picks: r.picks, probs: r.probs, unsettled: r.unsettled, hint: r.hint };
  if (r.error) return { action: 'none', would, error: r.error };
  return {
    action,
    would,
    output: r.hint ? { hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: r.hint } } : null,
  };
}

function isMain() {
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
}

if (isMain()) await runHook('router', handle);
