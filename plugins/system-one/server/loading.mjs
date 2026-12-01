import { option } from '../lib/config.mjs';

export const LOADING_MODES = ['always', 'core', 'deferred'];
export const CORE_TOOLS = ['find_in', 'judge', 'rerank', 'extract', 'verify_quote'];

export function loadingMode(value = option('tool_loading')) {
  const v = String(value ?? '').trim().toLowerCase();
  return LOADING_MODES.includes(v) ? v : 'core';
}

export function alwaysLoad(name, mode = loadingMode()) {
  return mode === 'always' || (mode === 'core' && CORE_TOOLS.includes(name));
}
