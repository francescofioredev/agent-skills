import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DEFAULT_MODE, abBucket, credentials, dataDir, isLive, limits, mode, price } from '../../lib/config.mjs';

const tmp = mkdtempSync(join(tmpdir(), 'so-config-'));
const clean = (...keys) => keys.forEach((k) => delete process.env[k]);

test('dataDir prefers CLAUDE_PLUGIN_DATA, then SYSTEM_ONE_DATA, then home', () => {
  process.env.HOME = join(tmp, 'home');
  process.env.CLAUDE_PLUGIN_DATA = join(tmp, 'plugin');
  process.env.SYSTEM_ONE_DATA = join(tmp, 'own');
  assert.equal(dataDir(), join(tmp, 'plugin'));
  clean('CLAUDE_PLUGIN_DATA');
  assert.equal(dataDir(), join(tmp, 'own'));
  clean('SYSTEM_ONE_DATA');
  assert.equal(dataDir(), join(tmp, 'home', '.local', 'share', 'system-one', 'data'));
});

test('mode reads env, then the plugin option, then config.json, then defaults to off', () => {
  process.env.SYSTEM_ONE_DATA = join(tmp, 'modes');
  clean('SYSTEM_ONE_ROUTER', 'SYSTEM_ONE_TRIM', 'CLAUDE_PLUGIN_OPTION_ROUTER');
  assert.equal(DEFAULT_MODE, 'off');
  assert.equal(mode('router'), 'off');
  writeFileSync(join(dataDir(), 'config.json'), JSON.stringify({ modes: { router: 'live', trim: 'bogus' } }));
  assert.equal(mode('router'), 'live');
  assert.equal(mode('trim'), 'off');
  process.env.CLAUDE_PLUGIN_OPTION_ROUTER = 'default';
  assert.equal(mode('router'), 'live', 'the default option defers to config.json');
  process.env.CLAUDE_PLUGIN_OPTION_ROUTER = '';
  assert.equal(mode('router'), 'live', 'an unset option defers to config.json');
  process.env.CLAUDE_PLUGIN_OPTION_ROUTER = 'ab';
  assert.equal(mode('router'), 'ab');
  process.env.SYSTEM_ONE_ROUTER = 'off';
  assert.equal(mode('router'), 'off');
  process.env.SYSTEM_ONE_ROUTER = 'nonsense';
  assert.equal(mode('router'), 'ab');
  clean('SYSTEM_ONE_ROUTER', 'CLAUDE_PLUGIN_OPTION_ROUTER');
});

test('ab splits by the first byte of sha256(sessionId + feature)', () => {
  process.env.SYSTEM_ONE_SCREEN = 'ab';
  let live = 0;
  for (let i = 0; i < 200; i++) {
    const sid = `session-${i}`;
    const even = createHash('sha256').update(`${sid}screen`).digest()[0] % 2 === 0;
    assert.equal(abBucket('screen', sid), even);
    assert.equal(isLive('screen', sid), even);
    assert.equal(isLive('screen', sid), even, 'stable for the same session');
    if (even) live += 1;
  }
  assert.ok(live > 60 && live < 140, `roughly half live, got ${live}`);
  process.env.SYSTEM_ONE_SCREEN = 'shadow';
  assert.equal(isLive('screen', 'session-0'), false);
  process.env.SYSTEM_ONE_SCREEN = 'live';
  assert.equal(isLive('screen', 'session-0'), true);
  clean('SYSTEM_ONE_SCREEN');
});

const CRED_KEYS = [
  'CLOUDFLARE_ACCOUNT_ID',
  'CLOUDFLARE_API_TOKEN',
  'TYPESAFE_API_KEY',
  'CLAUDE_PLUGIN_OPTION_CLOUDFLARE_ACCOUNT_ID',
  'CLAUDE_PLUGIN_OPTION_CLOUDFLARE_API_TOKEN',
  'CLAUDE_PLUGIN_OPTION_TYPESAFE_API_KEY',
];

test('missing credentials give a clear error that names no file', () => {
  clean(...CRED_KEYS);
  const cf = credentials('cloudflare');
  assert.equal(cf.ok, false);
  assert.match(cf.error, /^cloudflare credentials missing/);
  assert.match(cf.error, /cloudflare_api_token/);
  const ts = credentials('typesafe');
  assert.equal(ts.ok, false);
  assert.match(ts.error, /^typesafe credentials missing/);
  assert.match(ts.error, /TYPESAFE_API_KEY/);
  assert.doesNotMatch(`${cf.error} ${ts.error}`, /[~/]/);
});

test('credentials never read files under the home directory', () => {
  const home = join(tmp, 'cf-home');
  process.env.HOME = home;
  clean(...CRED_KEYS);
  mkdirSync(join(home, '.config', 'cloudflare'), { recursive: true });
  mkdirSync(join(home, '.config', 'typesafe'), { recursive: true });
  writeFileSync(join(home, '.config', 'cloudflare', 'workers-ai.env'), 'CLOUDFLARE_ACCOUNT_ID=acc\nCLOUDFLARE_API_TOKEN=tok\n');
  writeFileSync(join(home, '.config', 'typesafe', 'api_key'), 'key\n');
  assert.equal(credentials('cloudflare').ok, false);
  assert.equal(credentials('typesafe').ok, false);
});

test('plugin options win over env, and an empty option falls back to env', () => {
  clean(...CRED_KEYS);
  process.env.CLOUDFLARE_ACCOUNT_ID = 'env-acc';
  process.env.CLOUDFLARE_API_TOKEN = 'env-tok';
  process.env.TYPESAFE_API_KEY = 'env-key';
  process.env.CLAUDE_PLUGIN_OPTION_CLOUDFLARE_ACCOUNT_ID = '';
  process.env.CLAUDE_PLUGIN_OPTION_CLOUDFLARE_API_TOKEN = '';
  process.env.CLAUDE_PLUGIN_OPTION_TYPESAFE_API_KEY = '';
  assert.deepEqual(credentials('cloudflare'), { ok: true, accountId: 'env-acc', token: 'env-tok' });
  assert.deepEqual(credentials('typesafe'), { ok: true, key: 'env-key' });
  process.env.CLAUDE_PLUGIN_OPTION_CLOUDFLARE_ACCOUNT_ID = 'opt-acc';
  process.env.CLAUDE_PLUGIN_OPTION_TYPESAFE_API_KEY = 'opt-key';
  assert.deepEqual(credentials('cloudflare'), { ok: true, accountId: 'opt-acc', token: 'env-tok' });
  assert.deepEqual(credentials('typesafe'), { ok: true, key: 'opt-key' });
  clean(...CRED_KEYS);
});

test('limits and prices', () => {
  clean('SYSTEM_ONE_DAILY_USD', 'CLAUDE_PLUGIN_OPTION_DAILY_USD');
  assert.deepEqual(limits(), { dailyUsd: 1 });
  process.env.CLAUDE_PLUGIN_OPTION_DAILY_USD = '';
  assert.deepEqual(limits(), { dailyUsd: 1 });
  process.env.CLAUDE_PLUGIN_OPTION_DAILY_USD = '0.5';
  assert.deepEqual(limits(), { dailyUsd: 0.5 });
  process.env.SYSTEM_ONE_DAILY_USD = '0.25';
  assert.deepEqual(limits(), { dailyUsd: 0.25 }, 'env wins: the option always carries its default');
  clean('SYSTEM_ONE_DAILY_USD', 'CLAUDE_PLUGIN_OPTION_DAILY_USD');
  assert.equal(price('jev-1.14.0'), 0.042);
  assert.equal(price('clairic-flash'), 0.1);
  assert.equal(price('unknown'), 0);
});
