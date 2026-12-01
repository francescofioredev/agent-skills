import { readFileSync } from 'node:fs';
import { FEATURES, limits } from './config.mjs';
import { callsFile } from './log.mjs';

export function spentToday() {
  let text;
  try {
    text = readFileSync(callsFile(), 'utf8');
  } catch {
    return 0;
  }
  let sum = 0;
  for (const line of text.split('\n')) {
    if (!line) continue;
    try {
      const row = JSON.parse(line);
      if (FEATURES.includes(row.feature)) sum += Number(row.usd) || 0;
    } catch {}
  }
  return sum;
}

// The cap is shared by all hook features; `feature` is kept for per-feature caps later.
export function allow(_feature) {
  return spentToday() < limits().dailyUsd;
}
