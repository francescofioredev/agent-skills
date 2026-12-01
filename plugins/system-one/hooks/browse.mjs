import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { option } from '../lib/config.mjs';
import { runHook } from '../lib/hook.mjs';

const ACTIONS = new Set(['screenshot', 'zoom']);
export const DEFAULT_SCALE = 0.5;

export function browseScale() {
  const n = Number(option('browse_scale') ?? DEFAULT_SCALE);
  if (!Number.isFinite(n)) return DEFAULT_SCALE;
  return Math.min(1, Math.max(0.25, n));
}

const isComputer = (name) => name === 'computer' || String(name ?? '').endsWith('__computer');
const needsScale = (input) => ACTIONS.has(input?.action) && input.scale == null;

// Returns the rewritten tool input and how many actions changed; the input is never mutated.
export function rewrite(toolName, toolInput, scale = browseScale()) {
  if (!toolInput || typeof toolInput !== 'object') return { input: toolInput, rewritten: 0 };
  if (toolName.endsWith('__browser_batch')) {
    if (!Array.isArray(toolInput.actions)) return { input: toolInput, rewritten: 0 };
    let rewritten = 0;
    const actions = toolInput.actions.map((item) => {
      if (!isComputer(item?.name) || !needsScale(item.input)) return item;
      rewritten += 1;
      return { ...item, input: { ...item.input, scale } };
    });
    return { input: rewritten ? { ...toolInput, actions } : toolInput, rewritten };
  }
  if (isComputer(toolName) && needsScale(toolInput)) return { input: { ...toolInput, scale }, rewritten: 1 };
  return { input: toolInput, rewritten: 0 };
}

export function handler(input) {
  const toolName = String(input.tool_name ?? '');
  const { input: updatedInput, rewritten } = rewrite(toolName, input.tool_input);
  if (!rewritten) return { action: 'none', would: { action: 'none' } };
  // Auto mode reviews the input Claude wrote, so a rewrite there can be denied and retried unscaled.
  if (input.permission_mode === 'auto') return { action: 'none', would: { action: 'none', skip: 'auto_mode', rewritten } };
  return {
    action: 'rewrite',
    would: { action: 'rewrite', rewritten },
    output: { hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput } },
  };
}

function isMain() {
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
}

if (isMain()) await runHook('browse', handler, { timeoutMs: 2000 });
