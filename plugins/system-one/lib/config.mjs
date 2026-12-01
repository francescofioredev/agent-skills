import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const FEATURES = ['router', 'trim', 'screen', 'stop', 'compact'];
export const MODES = ['off', 'shadow', 'live', 'ab'];

const PRICES_PER_M = {
  'jev-1.14.0': 0.042,
  'clairic-flash': 0.1,
  clairic: 0.24,
  clef: 0.24,
  'clef-flash': 0.24,
};

export function dataDir() {
  const dir =
    process.env.CLAUDE_PLUGIN_DATA ||
    process.env.SYSTEM_ONE_DATA ||
    join(homedir(), '.local', 'share', 'system-one', 'data');
  mkdirSync(dir, { recursive: true });
  return dir;
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

export function mode(feature) {
  const env = process.env[`SYSTEM_ONE_${String(feature).toUpperCase()}`];
  if (MODES.includes(env)) return env;
  const file = readJson(join(dataDir(), 'config.json'));
  const fromFile = file?.modes?.[feature];
  if (MODES.includes(fromFile)) return fromFile;
  return 'shadow';
}

// MCP servers whose output screen checks; WebFetch is always screened.
export function screenServers() {
  const env = process.env.SYSTEM_ONE_SCREEN_MCP;
  if (env !== undefined) return env.split(',').map((s) => s.trim()).filter(Boolean);
  const list = readJson(join(dataDir(), 'config.json'))?.screen_mcp;
  return Array.isArray(list) ? list.map(String) : [];
}

export function abBucket(feature, sessionId) {
  const first = createHash('sha256').update(`${sessionId ?? ''}${feature}`).digest()[0];
  return first % 2 === 0;
}

export function isLive(feature, sessionId) {
  const m = mode(feature);
  if (m === 'live') return true;
  if (m === 'ab') return abBucket(feature, sessionId);
  return false;
}

function readEnvFile(path) {
  const out = {};
  if (!existsSync(path)) return out;
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return out;
  }
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

export function credentials(provider) {
  if (provider === 'typesafe') {
    let key = process.env.TYPESAFE_API_KEY?.trim();
    if (!key) {
      try {
        key = readFileSync(join(homedir(), '.config', 'typesafe', 'api_key'), 'utf8').trim();
      } catch {
        key = '';
      }
    }
    if (!key) {
      return { ok: false, error: 'typesafe credentials missing: set TYPESAFE_API_KEY or ~/.config/typesafe/api_key' };
    }
    return { ok: true, key };
  }
  if (provider === 'cloudflare') {
    let accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
    let token = process.env.CLOUDFLARE_API_TOKEN?.trim();
    if (!accountId || !token) {
      const file = readEnvFile(join(homedir(), '.config', 'cloudflare', 'workers-ai.env'));
      accountId ||= file.CLOUDFLARE_ACCOUNT_ID?.trim();
      token ||= file.CLOUDFLARE_API_TOKEN?.trim();
    }
    if (!accountId || !token) {
      return {
        ok: false,
        error:
          'cloudflare credentials missing: set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN or ~/.config/cloudflare/workers-ai.env',
      };
    }
    return { ok: true, accountId, token };
  }
  return { ok: false, error: `unknown provider ${provider}` };
}

export function limits() {
  const n = Number(process.env.SYSTEM_ONE_DAILY_USD ?? 1.0);
  return { dailyUsd: Number.isFinite(n) ? n : 1.0 };
}

export function price(model) {
  return PRICES_PER_M[model] ?? 0;
}
