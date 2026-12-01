import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), 'so-providers-'));
process.env.SYSTEM_ONE_DATA = join(tmp, 'data');
process.env.SYSTEM_ONE_FIXTURES = join(here, '../fixtures/core/providers');
delete process.env.CLAUDE_PLUGIN_DATA;

const jev = await import('../../lib/providers/jev.mjs');
const clef = await import('../../lib/providers/clef.mjs');
const clairic = await import('../../lib/providers/clairic.mjs');
const { jevInput, clefInput, clairicInput } = await import('../fixtures/core/inputs.mjs');

const replay = () => {
  process.env.SYSTEM_ONE_TRANSPORT = 'replay';
};
const liveNoCreds = () => {
  process.env.SYSTEM_ONE_TRANSPORT = 'live';
  process.env.HOME = join(tmp, 'empty-home');
  for (const k of ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN', 'TYPESAFE_API_KEY']) delete process.env[k];
};

test('jev replays the recorded Noul + Choice + Score answer', async () => {
  replay();
  const r = await jev.ask({ ...jevInput, feature: 'test' });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.model, 'jev-1.14.0');
  assert.deepEqual(Object.keys(r.answers).sort(), ['cause', 'failed', 'severity']);
  assert.equal(r.answers.failed.type, 'noul');
  assert.equal(r.answers.cause.type, 'choice');
  assert.equal(r.answers.severity.type, 'score');
  assert.ok(r.usage.input_tokens > 0);
  assert.ok(Math.abs(r.usd - (r.usage.input_tokens * 0.042) / 1e6) < 1e-12);
});

test('clef replays the synthetic fixture and unwraps result', async () => {
  replay();
  const r = await clef.ask({ ...clefInput, feature: 'test' });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.model, 'clef-flash');
  assert.equal(r.answers.coding.noul, 0.97);
});

test('clef 400 is an error with the provider message', async () => {
  replay();
  const r = await clef.ask({
    model: 'clef-flash',
    state: { prompt: 'bad request' },
    questions: { coding: clefInput.questions.coding },
    feature: 'test',
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /^clef 400: .*model/);
});

test('clairic replays the synthetic fixture', async () => {
  replay();
  const r = await clairic.run({ ...clairicInput, feature: 'test' });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.answers.total.value, 1220);
  assert.equal(r.result.answers.due.value, '2026-12-31');
  assert.ok(Math.abs(r.usd - (70 * 0.1) / 1e6) < 1e-12);
});

test('a replay miss is an error, not an empty answer', async () => {
  replay();
  const r = await jev.ask({ state: 'never recorded', questions: jevInput.questions, feature: 'test' });
  assert.equal(r.ok, false);
  assert.match(r.error, /^jev fixture: fixture missing [0-9a-f]{16}$/);
  assert.equal(r.answers, undefined);
});

test('missing cloudflare credentials fail clearly for clef and clairic', async () => {
  liveNoCreds();
  const c = await clef.ask({ ...clefInput, feature: 'test' });
  assert.equal(c.ok, false);
  assert.match(c.error, /^clef credentials: cloudflare credentials missing/);
  const k = await clairic.run({ ...clairicInput, feature: 'test' });
  assert.equal(k.ok, false);
  assert.match(k.error, /^clairic credentials: cloudflare credentials missing/);
});

test('missing typesafe credentials fail clearly for jev', async () => {
  liveNoCreds();
  const r = await jev.ask({ ...jevInput, feature: 'test' });
  assert.equal(r.ok, false);
  assert.match(r.error, /^jev credentials: typesafe credentials missing/);
});

test('answersFor flags missing answers', () => {
  assert.equal(jev.answersFor({ a: {}, b: {} }, { a: {} }), 'missing answers: b');
  assert.equal(jev.answersFor({ a: {} }, null), 'no answers');
  assert.equal(jev.answersFor({ a: {} }, { a: {} }), null);
});
