#!/usr/bin/env node
// Records Claude Code rate-limit readings for the system-one forecast tool.
// Copy anywhere and run it from your status line with the status-line JSON on stdin; it prints nothing.
// Writes to SYSTEM_ONE_USAGE_LOG, else ~/.claude/system-one/usage.jsonl.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function record(rateLimits) {
  const log = process.env.SYSTEM_ONE_USAGE_LOG || path.join(os.homedir(), '.claude', 'system-one', 'usage.jsonl');
  const account = process.env.CLAUDE_CONFIG_DIR ? path.basename(process.env.CLAUDE_CONFIG_DIR) : 'default';
  const stateFile = `${log}.state.json`;
  let state = {};
  try {
    state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  } catch {}
  const ts = Math.floor(Date.now() / 1000);
  let changed = false;
  for (const window of ['five_hour', 'seven_day']) {
    const w = rateLimits?.[window];
    if (typeof w?.used_percentage !== 'number') continue;
    const resets_at = w.resets_at ?? null;
    const key = `${account}/${window}`;
    const prev = state[key];
    if (prev && prev.used_percentage === w.used_percentage && prev.resets_at === resets_at) continue;
    fs.mkdirSync(path.dirname(log), { recursive: true });
    fs.appendFileSync(log, `${JSON.stringify({ ts, account, window, used_percentage: w.used_percentage, resets_at })}\n`);
    state[key] = { used_percentage: w.used_percentage, resets_at };
    changed = true;
  }
  if (changed) fs.writeFileSync(stateFile, JSON.stringify(state));
}

let input = '';
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', () => {
  try {
    record(JSON.parse(input).rate_limits);
  } catch {}
});
