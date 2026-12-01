import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { dataDir } from './config.mjs';

let meterState = { usd: 0, provider_ms: 0, calls: 0 };

export function resetMeter() {
  meterState = { usd: 0, provider_ms: 0, calls: 0 };
}

export function meter() {
  return { ...meterState };
}

export function account() {
  const dir = process.env.CLAUDE_CONFIG_DIR;
  return dir ? basename(dir.replace(/\/+$/, '')) || 'default' : 'default';
}

export function today() {
  return new Date().toISOString().slice(0, 10);
}

export function callsFile(day = today()) {
  return join(dataDir(), `calls-${day}.jsonl`);
}

function append(path, obj) {
  try {
    appendFileSync(path, `${JSON.stringify(obj)}\n`);
    return true;
  } catch {
    return false;
  }
}

export function logCall({ feature, provider, model, ms, input_tokens = 0, usd = 0, ok, error = null, session_id = null }) {
  meterState.usd += usd || 0;
  meterState.provider_ms += ms || 0;
  meterState.calls += 1;
  return append(callsFile(), {
    ts: new Date().toISOString(),
    feature,
    provider,
    model,
    ms,
    input_tokens,
    usd,
    ok,
    error,
    session_id,
    account: account(),
  });
}

export function logShadow(feature, fields) {
  try {
    const dir = join(dataDir(), 'shadow');
    mkdirSync(dir, { recursive: true });
    return append(join(dir, `${feature}.jsonl`), {
      ts: new Date().toISOString(),
      feature,
      account: account(),
      ...fields,
    });
  } catch {
    return false;
  }
}

export function saveOutput(text) {
  const id = createHash('sha256').update(String(text)).digest('hex').slice(0, 16);
  const dir = join(dataDir(), 'outputs');
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${id}.txt`);
  writeFileSync(path, String(text));
  return path;
}
