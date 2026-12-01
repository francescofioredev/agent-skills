import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toRanges } from '../../lib/select.mjs';
import { judgeQuestion, lineId, numbered, seededShuffle } from '../../lib/questions/tools.mjs';
import { bm25 } from '../../server/tools/rerank.mjs';
import { normalize } from '../../server/tools/verify_quote.mjs';
import { batchFields } from '../../server/tools/extract.mjs';
import { grid, parseSteps } from '../../server/tools/forecast.mjs';

test('toRanges merges adjacent and duplicate lines', () => {
  assert.deepEqual(toRanges([9, 3, 4, 4, 5, 12, 10]), [[3, 5], [9, 10], [12, 12]]);
  assert.deepEqual(toRanges([]), []);
});

test('lineId and numbered label lines from L000', () => {
  assert.equal(lineId(7), 'L007');
  assert.match(numbered(['a', 'b']), /L000.*a[\s\S]*L001.*b/);
});

test('seededShuffle is deterministic and keeps every item', () => {
  const items = Array.from({ length: 20 }, (_, i) => i);
  const a = seededShuffle(items, 'q');
  assert.deepEqual(a, seededShuffle(items, 'q'));
  assert.notDeepEqual(a, seededShuffle(items, 'other'));
  assert.deepEqual([...a].sort((x, y) => x - y), items);
});

test('judgeQuestion builds each kind and rejects bad input', () => {
  assert.equal(judgeQuestion({ question: 'ok?' }).type, 'noul');
  const c = judgeQuestion({ kind: 'choice', question: 'which?', options: ['x', 'y', 'z'], seed: 's' });
  assert.deepEqual(Object.keys(c.criteria).sort(), ['x', 'y', 'z']);
  assert.deepEqual(judgeQuestion({ kind: 'score', question: 'how?', levels: ['lo', 'hi'] }).criteria, ['lo', 'hi']);
  assert.throws(() => judgeQuestion({ kind: 'choice', question: 'q', options: ['only'] }), /2 to 255/);
  assert.throws(() => judgeQuestion({ kind: 'score', question: 'q', levels: ['one'] }), /2 to 10/);
  assert.throws(() => judgeQuestion({ kind: 'rank', question: 'q' }), /unknown kind/);
});

test('bm25 scores the matching doc highest and an unrelated one zero', () => {
  const s = bm25('rotate api key', ['rotate the api key now', 'billing runs monthly', 'api limits']);
  assert.ok(s[0] > s[2]);
  assert.equal(s[1], 0);
});

test('normalize folds quotes, dashes and whitespace', () => {
  assert.equal(normalize('  “It’s”  a\n\tdash — here '), '"It\'s" a dash - here');
});

test('batchFields batches plain scalars and leaves the rest', () => {
  const { fields, batched } = batchFields({
    a: { type: 'text' },
    b: { type: 'number', instructions: 'n' },
    d: { type: 'date' },
    e: { type: 'text', nullable: true },
  });
  assert.deepEqual(batched, ['a', 'b']);
  assert.deepEqual(Object.keys(fields).sort(), ['d', 'e', 'record']);
  assert.deepEqual(Object.keys(fields.record.properties), ['a', 'b']);
  assert.deepEqual(batchFields({ a: { type: 'text' } }).batched, []);
});

test('grid step-fills readings from the window start', () => {
  const resetsAt = 5 * 3600;
  const rows = [
    { ts: 0, used_percentage: 1 },
    { ts: 1500, used_percentage: 4 },
  ];
  assert.deepEqual(grid(rows, 'five_hour', resetsAt, 2400), [1, 1, 1, 4, 4]);
});

test('parseSteps reads arrays, step objects and drops junk', () => {
  assert.deepEqual(parseSteps({ value: [1, '2', null, 'x'] }), [1, 2, 0]);
  assert.deepEqual(parseSteps({ steps: [{ median: 5 }, { value: 6 }, { p50: 7 }] }), [5, 6, 7]);
  assert.deepEqual(parseSteps(null), []);
});
