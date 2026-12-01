import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
process.env.SYSTEM_ONE_TRANSPORT = 'replay';
process.env.SYSTEM_ONE_FIXTURES = join(here, '../fixtures/tools/providers');
process.env.SYSTEM_ONE_DATA = mkdtempSync(join(tmpdir(), 'so-tools-replay-'));
delete process.env.CLAUDE_PLUGIN_DATA;

const I = await import('../fixtures/tools/inputs.mjs');
const call = async (name, args) => (await import(`../../server/tools/${name}.mjs`)).default.handler(args);
const covers = (ranges, line) => ranges.some((r) => r.start <= line && line <= r.end);

test('find_in finds the port line', async () => {
  const r = await call('find_in', I.findIn.hit);
  assert.equal(r.verdict, 'found');
  assert.ok(r.p_found >= 0.7);
  assert.ok(covers(r.ranges, 7), JSON.stringify(r.ranges));
  assert.match(r.ranges.find((x) => covers([x], 7)).text, /7: .*port 8443/);
});

test('find_in says not here when the file does not answer', async () => {
  const r = await call('find_in', I.findIn.miss);
  assert.equal(r.verdict, 'not here');
  assert.deepEqual(r.ranges, []);
});

test('find_in windows a 600-line log and finds line 401', async () => {
  const r = await call('find_in', { ...I.findIn.log, text: I.log600() });
  assert.equal(r.lines_total, 600);
  assert.equal(r.errors, undefined, 'all three windows replayed');
  assert.equal(r.verdict, 'found');
  assert.ok(covers(r.ranges, I.NEEDLE_LINE), JSON.stringify(r.ranges.map(({ start, end }) => [start, end])));
});

test('find_in reports a provider error', async () => {
  const r = await call('find_in', I.findIn.error);
  assert.deepEqual(r, { ok: false, error: 'find_in: jev 500: synthetic provider error' });
});

test('judge answers noul, choice and score', async () => {
  const noul = await call('judge', I.judge.noul);
  assert.equal(noul.answer, true);
  assert.ok(noul.p_true > 0.9);
  const choice = await call('judge', I.judge.choice);
  assert.equal(choice.answer, 'database');
  const score = await call('judge', I.judge.score);
  assert.equal(score.label, 'mixed');
  assert.equal(score.answer, 1);
});

test('judge reads an image with Clef', async () => {
  const r = await call('judge', I.judge.image);
  assert.equal(r.model, 'clef-flash');
  assert.equal(r.answer, true);
});

test('judge reports provider errors', async () => {
  assert.equal((await call('judge', I.judge.error)).error, 'judge: jev 500: synthetic provider error');
  assert.equal((await call('judge', I.judge.imageError)).error, 'judge: clef 500: synthetic provider error');
});

test('rerank puts the answer first and the off-topic ones low', async () => {
  const r = await call('rerank', I.rerank);
  assert.equal(r.results[0].id, 'a');
  assert.ok(r.results[0].p_match > 0.7);
  assert.equal(r.results.length, 5);
  assert.ok(r.results.slice(1).every((x) => x.p_match < 0.3));
});

test('rerank reports a provider error', async () => {
  const r = await call('rerank', { query: I.rerank.errorQuery, candidates: I.rerank.candidates });
  assert.equal(r.error, 'rerank: jev 500: synthetic provider error');
});

test('verify_quote: exact match costs nothing', async () => {
  const r = await call('verify_quote', I.verify.exact);
  assert.equal(r.verdict, 'verified');
  assert.equal(r.method, 'exact');
  assert.deepEqual(r.lines, [7, 7]);
  assert.equal(r.usd, 0);
});

test('verify_quote: a paraphrase is verified, a wrong claim is contradicted', async () => {
  const ok = await call('verify_quote', I.verify.supports);
  assert.equal(ok.verdict, 'verified');
  assert.equal(ok.method, 'jev');
  const bad = await call('verify_quote', I.verify.contradicts);
  assert.equal(bad.verdict, 'contradicted');
  assert.equal(bad.exact_quote_found, true);
});

test('verify_quote reports a provider error', async () => {
  assert.equal((await call('verify_quote', I.verify.error)).error, 'verify_quote: jev 500: synthetic provider error');
});

test('extract batches plain fields and reads them', async () => {
  const r = await call('extract', I.extract.ok);
  assert.equal(r.model, 'clairic-flash');
  assert.equal(r.fields.vendor.value, 'Acme Srl');
  assert.equal(r.fields.total.value, 1250);
  assert.equal(r.fields.total.batched, true);
  assert.equal(r.fields.due.value, '2026-12-15');
  assert.equal(r.fallback, undefined);
});

test('extract falls back to clairic on a weak answer', async () => {
  const r = await call('extract', I.extract.weak);
  assert.equal(r.model, 'clairic');
  assert.equal(r.fallback, 'invalid record');
  assert.equal(r.fields.vendor.value, 'Rossi & Figli');
  assert.equal(r.fields.due.value, '2027-01-31');
});

test('extract reports a provider error', async () => {
  assert.equal((await call('extract', I.extract.error)).error, 'extract: clairic 500: synthetic provider error');
});

test('extract caps a list with no max_items and says when it hit the cap', async () => {
  const r = await call('extract', I.extractList.uncapped);
  assert.equal(r.fields.failed.value.length, 10);
  assert.equal(r.fields.failed.max_items, 10);
  assert.equal(r.fields.failed.capped, true);
});

test('extract keeps a caller max_items', async () => {
  const r = await call('extract', I.extractList.wide);
  assert.equal(r.fields.failed.value.length, 12);
  assert.equal(r.fields.failed.capped, undefined);
});

test('forecast gives the Clairic steps beside the baseline', async () => {
  const r = await call('forecast', I.forecast.ok);
  assert.equal(r.used_percentage, 38);
  assert.equal(r.baseline.method, 'burn');
  assert.equal(r.clairic.steps.length, 12);
  assert.ok(r.clairic.steps.every((v) => v >= 38 && v <= 100));
  assert.equal(r.clairic.hits_before_reset, false);
});

test('forecast keeps the baseline when Clairic fails', async () => {
  const r = await call('forecast', I.forecast.error);
  assert.equal(r.isError, true);
  const body = JSON.parse(r.content[0].text);
  assert.equal(body.baseline.method, 'burn');
  assert.equal(body.clairic, null);
  assert.equal(body.error, 'clairic 500: synthetic provider error');
});

test('compare_screens flags only the colour', async () => {
  const r = await call('compare_screens', I.compare.ok);
  assert.deepEqual(r.differ, ['colour']);
  assert.equal(r.aspects.layout.differs, false);
  assert.equal(r.overall.label, 'loosely');
  assert.deepEqual(r.not_on_reference, ['footer']);
  assert.equal(r.elements.length, 6);
  assert.deepEqual([r.missing, r.different, r.calls], [[], [], 3]);
});

test('compare_screens names missing and different elements', async () => {
  const r = await call('compare_screens', I.compare.named);
  assert.deepEqual(r.missing, ['caption']);
  assert.deepEqual(r.different, ['red square']);
  assert.deepEqual(r.elements[0], { name: 'red square', present: true, differs: true, p: { present: 0.93, same: 0.1 } });
  assert.equal(r.not_on_reference, undefined);
  assert.equal(r.calls, 2);
});

test('compare_screens skips the element pass on an empty list', async () => {
  const r = await call('compare_screens', I.compare.none);
  assert.deepEqual([r.elements, r.calls], [[], 1]);
});

test('compare_screens rejects bad element lists', async () => {
  assert.equal((await call('compare_screens', { ...I.compare.ok, elements: 'x' })).error, 'elements must be a list of strings');
  const many = Array.from({ length: 17 }, (_, i) => `e${i}`);
  assert.equal((await call('compare_screens', { ...I.compare.ok, elements: many })).error, 'give at most 16 elements');
});

test('compare_screens reports a provider error', async () => {
  assert.equal((await call('compare_screens', I.compare.error)).error, 'compare_screens: clef 500: synthetic provider error');
});
