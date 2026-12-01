import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { costOf } from '../../eval/lib/prices.mjs';
import { base64Size, browserAggregate, browserCollect, browserMarkdown, browserSession, chromeActions, pixelTokens, quarterCeiling, resultImages, scanBrowserFile } from '../../eval/impact/report.mjs';

const MODEL = 'claude-sonnet-5-5';
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.from([0, 0, 0x03, 0xe8, 0, 0, 0x01, 0xf4])]).toString('base64');
const T = (i) => new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString();
const CC = (n) => `mcp__claude-in-chrome__${n}`;

const usage = (ctx) => ({ input_tokens: 10, output_tokens: 5, cache_read_input_tokens: ctx - 10, cache_creation_input_tokens: 0 });
const asst = (i, id, ctx, uses = []) => ({ type: 'assistant', timestamp: T(i), message: { id, model: MODEL, usage: usage(ctx), content: uses.map(([uid, name, input]) => ({ type: 'tool_use', id: uid, name, input })) } });
const result = (i, uid, content) => ({ type: 'user', timestamp: T(i), message: { content: [{ type: 'tool_result', tool_use_id: uid, content }] } });
const shot = (w, h) => [{ type: 'text', text: `Successfully took a screenshot (${w}x${h}, jpeg)` }, { type: 'image', source: { type: 'base64', data: PNG } }];

function write(lines) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'browser-test-'));
  const file = path.join(dir, 's1.jsonl');
  fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  return { dir, file };
}

const session = [
  asst(1, 'm1', 1000, [['u1', CC('computer'), { action: 'screenshot' }]]),
  asst(1, 'm1', 1000, [['u1', CC('computer'), { action: 'screenshot' }]]),
  result(2, 'u1', shot(1000, 500)),
  asst(3, 'm2', 2000, [['u2', CC('computer'), { action: 'left_click', ref: 'ref_3' }]]),
  result(4, 'u2', [{ type: 'text', text: 'clicked' }]),
  asst(5, 'm3', 3000, [['u3', CC('computer'), { action: 'left_click', coordinate: [10, 20] }], ['u4', CC('read_page'), {}]]),
  result(6, 'u4', [{ type: 'text', text: 'tree' }]),
  asst(7, 'm4', 4000, [['u5', CC('browser_batch'), { actions: [{ name: 'computer', input: { action: 'screenshot', scale: 0.5 } }, { name: 'find', input: { query: 'x' } }, { name: 'computer', input: { action: 'left_click', coordinate: [1, 2] } }] }]]),
  result(8, 'u5', [{ type: 'text', text: '[computer:screenshot] done (500x250, jpeg)' }, { type: 'text', text: '[find] 1 match' }, { type: 'image', source: { type: 'base64', data: PNG } }]),
  asst(9, 'm5', 5000),
];

test('base64Size and pixelTokens', () => {
  assert.deepEqual(base64Size(PNG), { w: 1000, h: 500 });
  assert.equal(pixelTokens(1000, 500), 667);
  assert.equal(pixelTokens(4000, 3000), 1600);
  assert.equal(pixelTokens(1568, 600), Math.round((1568 * 600) / 750));
  assert.equal(pixelTokens(null, null), 1600);
});

test('chromeActions expands browser_batch', () => {
  const acts = chromeActions(CC('browser_batch'), { actions: [{ name: 'computer', input: { action: 'screenshot', scale: 0.5 } }, { name: 'find', input: {} }] });
  assert.deepEqual(acts.map((a) => [a.tool, a.action, a.scale]), [['computer', 'screenshot', 0.5], ['find', null, undefined]]);
});

test('resultImages reads size from the text before the image, else the header', () => {
  const [a] = resultImages(shot(800, 600));
  assert.equal(a.tokens, 640);
  const [b] = resultImages([{ type: 'image', source: { data: PNG } }]);
  assert.equal(b.tokens, 667);
  assert.deepEqual(resultImages('plain'), []);
});

test('a session counts actions, images and the cache-read cost after each image', async () => {
  const { dir, file } = write(session);
  const t = await scanBrowserFile(file);
  const s = browserSession([t], { session: 's1', workspace: 'w' });
  assert.equal(t.rows.length, 5);
  assert.equal(s.chrome_calls, 7);
  assert.equal(s.tools.computer, 5);
  assert.equal(s.tools.read_page, 1);
  assert.equal(s.tools.find, 1);
  assert.equal(s.screenshots, 2);
  assert.equal(s.scaled_screenshots, 1);
  assert.equal(s.clicks_ref, 1);
  assert.equal(s.clicks_coordinate, 2);
  assert.equal(s.images, 2);
  assert.equal(s.image_tokens, 667 + 167);
  const read = (n) => (n * costOf(MODEL, { cache_read_input_tokens: 1e6 }).usd) / 1e6;
  assert.ok(Math.abs(s.image_cache_read_usd - (read(667) * 4 + read(167) * 1)) < 1e-12);
  assert.equal(s.peak_context, 5000);
  assert.equal(s.image_tokens_at_peak, 667 + 167);
  assert.ok(s.image_cache_read_usd < s.session_usd);
  fs.rmSync(dir, { recursive: true });
});

test('images stop counting at a compaction', async () => {
  const lines = [
    asst(1, 'a', 1000, [['u1', CC('computer'), { action: 'screenshot' }]]),
    result(2, 'u1', shot(1000, 500)),
    asst(3, 'b', 2000),
    { type: 'user', timestamp: T(4), isCompactSummary: true, message: { content: 'summary' } },
    asst(5, 'c', 900),
    asst(6, 'd', 950),
  ];
  const { dir, file } = write(lines);
  const s = browserSession([await scanBrowserFile(file)], { session: 's', workspace: 'w' });
  const read = (n) => (n * costOf(MODEL, { cache_read_input_tokens: 1e6 }).usd) / 1e6;
  assert.ok(Math.abs(s.image_cache_read_usd - read(667)) < 1e-12);
  assert.equal(s.peak_context, 2000);
  assert.equal(s.image_tokens_at_peak, 667);
  fs.rmSync(dir, { recursive: true });
});

test('the time window excludes calls and a forked copy is counted once', async () => {
  const { dir, file } = write(session);
  const all = await scanBrowserFile(file, { to: T(3) });
  assert.equal(all.actions.length, 1);
  assert.equal(all.images.length, 1);
  const seen = new Set();
  await scanBrowserFile(file, { seen });
  const again = await scanBrowserFile(file, { seen });
  assert.equal(again.actions.length, 0);
  assert.equal(again.rows.length, 0);
  fs.rmSync(dir, { recursive: true });
});

test('aggregate pools sessions and the quarter ceiling is 75% of image cost', async () => {
  const { dir, file } = write(session);
  const data = await browserCollect([{ workspace: 'w', session: 's1', file, subs: [] }]);
  const agg = browserAggregate(data, { B: 50, seed: 1 });
  assert.equal(agg.scanned_sessions, 1);
  assert.equal(agg.overall.sessions, 1);
  assert.equal(agg.overall.images, 2);
  const q = quarterCeiling(agg.overall);
  assert.ok(Math.abs(q.saved_usd - 0.75 * (agg.overall.image_cache_read_usd + agg.overall.image_cache_write_usd)) < 1e-12);
  assert.match(browserMarkdown(agg), /Ceiling if each screenshot cost a quarter/);
  fs.rmSync(dir, { recursive: true });
});

test('sessions without Chrome calls are scanned but not reported', async () => {
  const { dir, file } = write([asst(1, 'x', 100)]);
  const data = await browserCollect([{ workspace: 'w', session: 's', file, subs: [] }]);
  assert.equal(data.scanned, 1);
  assert.equal(data.sessions.length, 0);
  fs.rmSync(dir, { recursive: true });
});
