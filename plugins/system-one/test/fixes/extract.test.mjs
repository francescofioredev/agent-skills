import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import extract from '../../server/tools/extract.mjs';

const ENV = ['SYSTEM_ONE_DATA', 'SYSTEM_ONE_TRANSPORT', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN', 'CLAUDE_PLUGIN_DATA'];
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
const realFetch = globalThis.fetch;
const CLAIRIC_TYPES = ['text', 'number', 'compute', 'date', 'time', 'datetime', 'duration', 'boolean', 'enum', 'object', 'list', 'estimate', 'forecast'];
let bodies;
let dir;

const pdf = (pages, name) => {
  const objs = Array.from({ length: pages }, (_, i) => `${i + 3} 0 obj\n<< /Type /Page /Parent 2 0 R >>\nendobj\n`).join('');
  const p = join(dir, name);
  writeFileSync(p, `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Count ${pages} >>\nendobj\n${objs}%%EOF\n`);
  return p;
};
const png = (name, bytes = 64) => {
  const p = join(dir, name);
  writeFileSync(p, Buffer.alloc(bytes, 1));
  return p;
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'extract-fix-'));
  process.env.SYSTEM_ONE_DATA = join(dir, 'data');
  delete process.env.SYSTEM_ONE_TRANSPORT;
  delete process.env.CLAUDE_PLUGIN_DATA;
  process.env.CLOUDFLARE_ACCOUNT_ID = 'test-account';
  process.env.CLOUDFLARE_API_TOKEN = 'test-token';
  bodies = [];
  globalThis.fetch = async (_url, init) => {
    const req = JSON.parse(init.body);
    bodies.push(req);
    const answers = Object.fromEntries(Object.keys(req.fields).map((k) => [k, { value: 'x', p_null: 0.01, confidence: 0.9 }]));
    return new Response(JSON.stringify({ result: { model: req.model, answers, usage: { input_tokens: 1, output_tokens: 1 } }, success: true }), { status: 200 });
  };
});

afterEach(() => {
  globalThis.fetch = realFetch;
  for (const k of ENV) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const fieldTypes = (body) => {
  const out = [];
  const walk = (f) => {
    if (!f || typeof f !== 'object') return;
    if (typeof f.type === 'string') out.push(f.type);
    if (typeof f.items === 'string') out.push(f.items);
    walk(f.items);
    for (const p of Object.values(f.properties || {})) walk(p);
  };
  for (const f of Object.values(body.fields)) walk(f);
  return out;
};

test('extract maps JSON-style type names to Clairic types', async () => {
  const r = await extract.handler({
    text: 'Invoice 7 from Acme, total 12.50, paid',
    fields: {
      vendor: { type: 'string' },
      count: { type: 'integer' },
      total: { type: 'float' },
      paid: { type: 'bool' },
      lines: { type: 'list', items: 'string' },
      rows: { type: 'list', items: { type: 'object', properties: { sku: { type: 'string' }, qty: { type: 'integer' } } } },
    },
  });
  assert.equal(r.ok, undefined, JSON.stringify(r));
  assert.ok(bodies.length >= 1);
  for (const t of fieldTypes(bodies[0])) assert.ok(CLAIRIC_TYPES.includes(t), `sent type ${t}`);
  const count = JSON.stringify(bodies[0]);
  assert.match(count, /"integer":true/);
});

test('extract gives a list without items text items', async () => {
  const r = await extract.handler({ text: 'a, b', fields: { tags: { type: 'list' } } });
  assert.equal(r.ok, undefined, JSON.stringify(r));
  assert.equal(bodies[0].fields.tags.items, 'text');
});

test('extract rejects an unknown field type with a tool error', async () => {
  const r = await extract.handler({ text: 'x', fields: { a: { type: 'text' }, b: { type: 'uuid' } } });
  assert.equal(r.ok, false);
  assert.match(r.error, /field b: unknown type "uuid"/);
  assert.match(r.error, /text, number/);
  assert.equal(bodies.length, 0);
});

test('extract inputSchema enum matches exactly what the tool accepts', async () => {
  const { ACCEPTED_TYPES } = await import('../../server/tools/extract.mjs');
  const en = extract.inputSchema.properties.fields.additionalProperties.properties.type.enum;
  assert.deepEqual([...en].sort(), [...ACCEPTED_TYPES].sort());
  for (const t of CLAIRIC_TYPES) assert.ok(en.includes(t), t);
  for (const t of en) {
    const r = await extract.handler({ text: 'x', fields: { a: { type: t, enum: ['x'], min: 0, max: 1, items: 'text', properties: { p: { type: 'text' } }, horizon: 2 } } });
    assert.doesNotMatch(String(r.error || ''), /unknown type/, t);
  }
});

test('extract refuses more than 4 images plus PDF pages and says how to split', async () => {
  const r = await extract.handler({ fields: { a: { type: 'text' } }, images: [png('a.png'), png('b.png'), png('c.png')], documents: [pdf(2, 'd.pdf')] });
  assert.equal(r.ok, false);
  assert.match(r.error, /at most 4 images and PDF pages/);
  assert.match(r.error, /3 images \+ 2 PDF pages = 5/);
  assert.match(r.error, /split/i);
  assert.equal(bodies.length, 0);
});

test('extract accepts exactly 4 images and PDF pages', async () => {
  const r = await extract.handler({ fields: { a: { type: 'text' } }, images: [png('a.png'), png('b.png')], documents: [pdf(2, 'd.pdf')] });
  assert.equal(r.ok, undefined, JSON.stringify(r));
  assert.equal(bodies[0].images.length, 2);
});

test('extract refuses a file over 4 MiB and a set over 8 MiB', async () => {
  const big = extract.handler({ fields: { a: { type: 'text' } }, images: [png('big.png', 4 * 1024 * 1024 + 1)] });
  const r1 = await big;
  assert.equal(r1.ok, false);
  assert.match(r1.error, /4 MiB/);
  const r2 = await extract.handler({ fields: { a: { type: 'text' } }, images: [png('a.png', 3.5 * 1024 * 1024), png('b.png', 3.5 * 1024 * 1024), png('c.png', 3.5 * 1024 * 1024)] });
  assert.equal(r2.ok, false);
  assert.match(r2.error, /8 MiB/);
  assert.equal(bodies.length, 0);
});
