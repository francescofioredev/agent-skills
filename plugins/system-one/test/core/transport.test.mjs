import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, '../fixtures/core/providers');
process.env.SYSTEM_ONE_DATA = mkdtempSync(join(tmpdir(), 'so-transport-'));
delete process.env.CLAUDE_PLUGIN_DATA;

const { requestHash, send, callProvider, transportMode } = await import('../../lib/transport.mjs');
const { jevInput } = await import('../fixtures/core/inputs.mjs');

function server(handler) {
  return new Promise((resolve) => {
    const s = createServer(handler);
    s.listen(0, '127.0.0.1', () => resolve({ s, url: `http://127.0.0.1:${s.address().port}/` }));
  });
}

test('requestHash ignores key order', () => {
  assert.equal(requestHash({ a: 1, b: { c: 2, d: [1, { e: 3, f: 4 }] } }), requestHash({ b: { d: [1, { f: 4, e: 3 }], c: 2 }, a: 1 }));
  assert.notEqual(requestHash({ a: 1 }), requestHash({ a: 2 }));
  assert.match(requestHash({}), /^[0-9a-f]{16}$/);
});

test('transportMode defaults to live', () => {
  delete process.env.SYSTEM_ONE_TRANSPORT;
  assert.equal(transportMode(), 'live');
  process.env.SYSTEM_ONE_TRANSPORT = 'bogus';
  assert.equal(transportMode(), 'live');
});

test('replay hit returns the recorded response', async () => {
  process.env.SYSTEM_ONE_TRANSPORT = 'replay';
  process.env.SYSTEM_ONE_FIXTURES = fixtures;
  const body = { model: 'jev-1.14.0', state: jevInput.state, questions: jevInput.questions };
  const r = await send({ url: 'http://unused.invalid/', body });
  assert.equal(r.ok, true);
  assert.equal(r.json.model, 'jev-1.14.0');
});

test('replay miss is an error, never an empty answer', async () => {
  process.env.SYSTEM_ONE_TRANSPORT = 'replay';
  process.env.SYSTEM_ONE_FIXTURES = fixtures;
  const r = await send({ url: 'http://unused.invalid/', body: { not: 'recorded' } });
  assert.equal(r.ok, false);
  assert.equal(r.kind, 'fixture');
  assert.match(r.detail, /^fixture missing [0-9a-f]{16}$/);
  delete process.env.SYSTEM_ONE_FIXTURES;
  const r2 = await send({ url: 'http://unused.invalid/', body: { not: 'recorded' } });
  assert.equal(r2.detail, 'SYSTEM_ONE_FIXTURES not set');
});

test('a slow provider times out with ok:false', async () => {
  process.env.SYSTEM_ONE_TRANSPORT = 'live';
  const { s, url } = await server((_req, res) => setTimeout(() => res.end('{}'), 2000));
  const t0 = Date.now();
  const r = await send({ url, body: { x: 1 }, timeoutMs: 200 });
  s.closeAllConnections();
  s.close();
  assert.equal(r.ok, false);
  assert.equal(r.kind, 'timeout');
  assert.ok(Date.now() - t0 < 1000, 'returns near the deadline');
});

test('callProvider turns a timeout into {ok:false} and logs a call line', async () => {
  process.env.SYSTEM_ONE_TRANSPORT = 'live';
  const { s, url } = await server((_req, res) => setTimeout(() => res.end('{}'), 2000));
  const r = await callProvider({
    provider: 'jev',
    model: 'jev-1.14.0',
    url,
    headers: {},
    body: { x: 2 },
    timeoutMs: 150,
    feature: 'router',
    parse: () => ({ ok: true, payload: {} }),
  });
  s.closeAllConnections();
  s.close();
  assert.equal(r.ok, false);
  assert.match(r.error, /^jev timeout: /);
  const file = readdirSync(process.env.SYSTEM_ONE_DATA).find((f) => f.startsWith('calls-'));
  const rows = readFileSync(join(process.env.SYSTEM_ONE_DATA, file), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(rows.at(-1).ok, false);
  assert.match(rows.at(-1).error, /timeout/);
});

test('retries a 500, then succeeds', async () => {
  process.env.SYSTEM_ONE_TRANSPORT = 'live';
  let hits = 0;
  const { s, url } = await server((_req, res) => {
    hits += 1;
    res.statusCode = hits === 1 ? 500 : 200;
    res.end(JSON.stringify(hits === 1 ? { detail: 'boom' } : { answers: {} }));
  });
  const r = await send({ url, body: { x: 3 }, timeoutMs: 3000 });
  s.close();
  assert.equal(r.ok, true);
  assert.equal(hits, 2);
});

test('a 400 is not retried and carries the provider detail', async () => {
  process.env.SYSTEM_ONE_TRANSPORT = 'live';
  let hits = 0;
  const { s, url } = await server((_req, res) => {
    hits += 1;
    res.statusCode = 400;
    res.end(JSON.stringify({ detail: 'bad question' }));
  });
  const r = await send({ url, body: { x: 4 }, timeoutMs: 3000 });
  s.close();
  assert.deepEqual([r.ok, r.kind, r.detail, hits], [false, '400', 'bad question', 1]);
});
