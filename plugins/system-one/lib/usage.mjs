import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const WINDOWS = ['five_hour', 'seven_day'];

export function usageLogPath() {
  return (
    process.env.SYSTEM_ONE_USAGE_LOG?.trim() ||
    process.env.CLAUDE_PLUGIN_OPTION_USAGE_LOG?.trim() ||
    join(homedir(), '.claude', 'system-one', 'usage.jsonl')
  );
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return {};
  }
}

// Appends {ts, account, window, used_percentage, resets_at} when the reading changed for that account and window.
export function appendSample(row, path = usageLogPath()) {
  if (!WINDOWS.includes(row?.window) || typeof row.used_percentage !== 'number') return false;
  const account = row.account || 'default';
  const resets_at = row.resets_at ?? null;
  const stateFile = `${path}.state.json`;
  const state = readJson(stateFile);
  const key = `${account}/${row.window}`;
  const prev = state[key];
  if (prev && prev.used_percentage === row.used_percentage && prev.resets_at === resets_at) return false;
  const ts = Number.isFinite(row.ts) ? row.ts : Math.floor(Date.now() / 1000);
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, `${JSON.stringify({ ts, account, window: row.window, used_percentage: row.used_percentage, resets_at })}\n`);
  state[key] = { used_percentage: row.used_percentage, resets_at };
  writeFileSync(stateFile, JSON.stringify(state));
  return true;
}

// Rows of the log, skipping bad lines; null when the file is missing.
export function readSamples(path = usageLogPath()) {
  let raw;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    return null;
  }
  const rows = [];
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    try {
      rows.push(JSON.parse(line));
    } catch {}
  }
  return rows;
}
