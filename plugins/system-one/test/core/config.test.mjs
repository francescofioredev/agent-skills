import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { abBucket, credentials, dataDir, isLive, limits, mode, price } from '../../lib/config.mjs';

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

test('mode reads env, then config.json, then defaults to shadow', () => {
  process.env.SYSTEM_ONE_DATA = join(tmp, 'modes');
  clean('SYSTEM_ONE_ROUTER', 'SYSTEM_ONE_TRIM');
  assert.equal(mode('router'), 'shadow');
  writeFileSync(join(dataDir(), 'config.json'), JSON.stringify({ modes: { router: 'live', trim: 'bogus' } }));
  assert.equal(mode('router'), 'live');
  assert.equal(mode('trim'), 'shadow');
  process.env.SYSTEM_ONE_ROUTER = 'off';
  assert.equal(mode('router'), 'off');
  process.env.SYSTEM_ONE_ROUTER = 'nonsense';
  assert.equal(mode('router'), 'live');
  clean('SYSTEM_ONE_ROUTER');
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

test('missing cloudflare credentials give a clear error', () => {
  process.env.HOME = join(tmp, 'empty-home');
  clean('CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN', 'TYPESAFE_API_KEY');
  const cf = credentials('cloudflare');
  assert.equal(cf.ok, false);
  assert.match(cf.error, /^cloudflare credentials missing/);
  const ts = credentials('typesafe');
  assert.equal(ts.ok, false);
  assert.match(ts.error, /^typesafe credentials missing/);
});

test('cloudflare credentials come from env or the env file', () => {
  const home = join(tmp, 'cf-home');
  process.env.HOME = home;
  clean('CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN');
  const dir = join(home, '.config', 'cloudflare');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'workers-ai.env'), 'export CLOUDFLARE_ACCOUNT_ID="acc"\nCLOUDFLARE_API_TOKEN=tok\n');
  assert.deepEqual(credentials('cloudflare'), { ok: true, accountId: 'acc', token: 'tok' });
  process.env.CLOUDFLARE_ACCOUNT_ID = 'env-acc';
  assert.equal(credentials('cloudflare').accountId, 'env-acc');
  clean('CLOUDFLARE_ACCOUNT_ID');
});

test('limits and prices', () => {
  clean('SYSTEM_ONE_DAILY_USD');
  assert.deepEqual(limits(), { dailyUsd: 1 });
  process.env.SYSTEM_ONE_DAILY_USD = '0.25';
  assert.deepEqual(limits(), { dailyUsd: 0.25 });
  clean('SYSTEM_ONE_DAILY_USD');
  assert.equal(price('jev-1.14.0'), 0.042);
  assert.equal(price('clairic-flash'), 0.1);
  assert.equal(price('unknown'), 0);
});
