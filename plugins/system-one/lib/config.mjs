import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const FEATURES = ['router', 'trim', 'screen', 'stop', 'compact', 'browse', 'look'];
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

// Fresh installs run no hook until the user turns it on.
export const DEFAULT_MODE = 'off';

// A userConfig value; Claude Code passes unset options as '' (and the mode picker as 'default').
export function option(key) {
  const v = process.env[`CLAUDE_PLUGIN_OPTION_${key.toUpperCase()}`]?.trim();
  return v && v !== 'default' ? v : undefined;
}

export function mode(feature) {
  const env = process.env[`SYSTEM_ONE_${String(feature).toUpperCase()}`];
  if (MODES.includes(env)) return env;
  const opt = option(String(feature));
  if (MODES.includes(opt)) return opt;
  const file = readJson(join(dataDir(), 'config.json'));
  const fromFile = file?.modes?.[feature];
  if (MODES.includes(fromFile)) return fromFile;
  return DEFAULT_MODE;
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

export function credentials(provider) {
  if (provider === 'typesafe') {
    const key = option('typesafe_api_key') || process.env.TYPESAFE_API_KEY?.trim();
    if (!key) {
      return {
        ok: false,
        error: 'typesafe credentials missing: set the typesafe_api_key plugin option or TYPESAFE_API_KEY',
      };
    }
    return { ok: true, key };
  }
  if (provider === 'cloudflare') {
    const accountId = option('cloudflare_account_id') || process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
    const token = option('cloudflare_api_token') || process.env.CLOUDFLARE_API_TOKEN?.trim();
    if (!accountId || !token) {
      return {
        ok: false,
        error:
          'cloudflare credentials missing: set the cloudflare_account_id and cloudflare_api_token plugin options or CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN',
      };
    }
    return { ok: true, accountId, token };
  }
  return { ok: false, error: `unknown provider ${provider}` };
}

export function limits() {
  const raw = process.env.SYSTEM_ONE_DAILY_USD ?? option('daily_usd') ?? 1.0;
  const n = Number(raw);
  return { dailyUsd: Number.isFinite(n) ? n : 1.0 };
}

export function price(model) {
  return PRICES_PER_M[model] ?? 0;
}
