import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as router from '../../eval/score-router.mjs';
import * as trim from '../../eval/score-trim.mjs';
import { promptText, mcpServer, resultText } from '../../eval/lib/transcript.mjs';

test('router matches plugin-prefixed skills and MCP servers through their tools', () => {
  assert.ok(router.matches('figma:figma-use', 'figma-use'));
  assert.ok(router.matches('mcp__linear__get_issue', 'linear'));
  assert.ok(router.matches('mcp:linear', 'linear'));
  assert.ok(!router.matches('pdf', 'docx'));
  assert.ok(!router.matches(null, 'pdf'));
});

test('router sample keeps covered rows first and fills with uncovered', () => {
  const rows = [
    { id: 'c', used: {} }, { id: 'a', used: { skills: ['pdf'] } }, { id: 'b', used: {} }, { id: 'd', used: { mcp_servers: ['x'] } },
  ];
  assert.deepEqual(router.sample(rows, 3).map((r) => r.id), ['a', 'd', 'b']);
  assert.equal(router.sample(rows, 0).length, 4);
});

test('router scoreRows counts top1, top3, wrong and needless loads', () => {
  const s = router.scoreRows([
    { gold: ['pdf'], picks: ['pdf'], ms: 10, dropped: 0 },
    { gold: ['pdf'], picks: ['docx', 'pdf'], ms: 20, dropped: 0 },
    { gold: [], picks: ['pdf'], ms: 30, dropped: 1 },
    { gold: [], picks: [], unsettled: true, ms: 40, dropped: 0 },
  ]);
  assert.equal(s.top1, 0.5);
  assert.equal(s.top3, 1);
  assert.equal(s.wrong_load, 0.5);
  assert.equal(s.needless_load, 0.5);
  assert.equal(s.unsettled, 0.25);
  assert.equal(s.gold_outside_roster, 1);
});

test('trim keptReferenced checks referenced lines in the returned text', () => {
  const out = 'alpha\nbeta\ngamma';
  assert.equal(trim.keptReferenced(out, 'alpha\ngamma', [1, 2, 3]), 2);
  assert.equal(trim.keptReferenced(out, null, [1, 2]), 2);
});

test('trim scoreRows reports recall and chars removed', () => {
  const s = trim.scoreRows([
    { referenced: 2, kept: 2, chars: 100, chars_after: 40, ms: 5 },
    { referenced: 2, kept: 1, chars: 100, chars_after: 60, ms: 7 },
    { referenced: 0, kept: 0, chars: 100, chars_after: 100, pass_through: true, ms: 1 },
  ]);
  assert.equal(s.recall, 0.75);
  assert.equal(s.full_recall_rows, 0.5);
  assert.equal(s.chars_removed, round2((300 - 200) / 300));
  assert.equal(s.pass_through, round2(1 / 3));
});

test('transcript helpers read prompts and tool names', () => {
  assert.equal(promptText({ type: 'user', message: { content: 'fix the build' } }), 'fix the build');
  assert.equal(promptText({ type: 'user', message: { content: [{ type: 'tool_result', content: 'x' }] } }), null);
  assert.equal(promptText({ type: 'user', isMeta: true, message: { content: 'x' } }), null);
  assert.equal(mcpServer('mcp__linear__get_issue'), 'linear');
  assert.equal(resultText({ content: [{ type: 'text', text: 'a' }, { type: 'image' }] }), 'a');
});

function round2(x) {
  return Math.round(x * 1e4) / 1e4;
}
