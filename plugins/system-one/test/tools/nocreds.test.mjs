import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const tmp = mkdtempSync(join(tmpdir(), 'so-tools-nocreds-'));
process.env.SYSTEM_ONE_TRANSPORT = 'live';
process.env.SYSTEM_ONE_DATA = join(tmp, 'data');
process.env.HOME = join(tmp, 'empty-home');
delete process.env.CLAUDE_PLUGIN_DATA;
for (const k of ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN', 'TYPESAFE_API_KEY']) delete process.env[k];
globalThis.fetch = () => {
  throw new Error('no network in this test');
};

const I = await import('../fixtures/tools/inputs.mjs');
const call = async (name, args) => (await import(`../../server/tools/${name}.mjs`)).default.handler(args);
const MISSING = /Cloudflare credentials missing/;

test('extract without Cloudflare credentials is an error', async () => {
  const r = await call('extract', I.extract.ok);
  assert.equal(r.ok, false);
  assert.match(r.error, MISSING);
});

test('judge on an image without Cloudflare credentials is an error', async () => {
  const r = await call('judge', I.judge.image);
  assert.equal(r.ok, false);
  assert.match(r.error, MISSING);
});

test('compare_screens without Cloudflare credentials is an error', async () => {
  const r = await call('compare_screens', I.compare.ok);
  assert.equal(r.ok, false);
  assert.match(r.error, MISSING);
});

test('forecast without Cloudflare credentials still returns the baseline', async () => {
  const r = await call('forecast', I.forecast.ok);
  assert.equal(r.isError, true);
  const body = JSON.parse(r.content[0].text);
  assert.match(body.error, MISSING);
  assert.equal(body.baseline.method, 'burn');
  assert.equal(body.baseline.pct_per_hour, 12);
});
