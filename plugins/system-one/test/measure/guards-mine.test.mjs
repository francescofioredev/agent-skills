import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mineGuards } from '../../eval/lib/guards-mine.mjs';
import { defaultRoot, projectRoots } from '../../eval/lib/transcript.mjs';
import { finishTrim, hasSecret, mineFile } from '../../eval/mine.mjs';

const FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'measure', 'guards-transcript.jsonl');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 's1-mine-'));

function collect() {
  const rows = { screen: [], stop: [], compact: [] };
  return { rows, sink: { known: () => false, skip: () => {}, screen: (r) => rows.screen.push(r), stop: (r) => rows.stop.push(r), compact: (r) => rows.compact.push(r) } };
}

test('projectRoots uses the standard root unless roots are given, and drops missing ones', () => {
  const dir = tmp();
  assert.equal(defaultRoot({ CLAUDE_CONFIG_DIR: dir }), path.join(dir, 'projects'));
  assert.deepEqual(projectRoots([], { CLAUDE_CONFIG_DIR: dir }), []);
  fs.mkdirSync(path.join(dir, 'projects'));
  assert.deepEqual(projectRoots([], { CLAUDE_CONFIG_DIR: dir }), [path.join(dir, 'projects')]);
  assert.deepEqual(projectRoots([dir, path.join(dir, 'missing')]), [dir]);
});

test('mineGuards mines screen, stop and compact rows from one transcript', async () => {
  const out = tmp();
  const { rows, sink } = collect();
  await mineGuards({ file: FIXTURE, workspace: 'w', kind: 'main', session: 's' }, sink, { screen: true, stop: true, compact: true }, out, hasSecret);

  assert.equal(rows.screen.length, 1);
  assert.equal(rows.screen[0].tool_name, 'WebFetch');
  assert.ok(rows.screen[0].output.startsWith('Release notes'));

  assert.equal(rows.stop.length, 2);
  const [first, second] = rows.stop;
  assert.equal(first.next_prompt, 'That is wrong, the build still fails on CI');
  assert.deepEqual(first.this_commands, ['npm run build']);
  assert.deepEqual(first.next_calls, [{ name: 'Bash', command: 'npm run build', isError: true }]);
  assert.equal(second.next_prompt, null);
  assert.ok(fs.readFileSync(path.join(out, first.transcript_file), 'utf8').includes('npm run build'));

  assert.equal(rows.compact.length, 1);
  assert.equal(rows.compact[0].post_calls.length, 1);
  assert.match(rows.compact[0].post_calls[0].input, /src\/widget\.js/);
  const before = fs.readFileSync(path.join(out, rows.compact[0].transcript_file), 'utf8').trim().split('\n');
  assert.equal(before.length, 10);
});

test('mineFile records the last assistant text before each tool call', async () => {
  const trims = [];
  const sink = { router: () => {}, trimmer: (p) => trims.push(p), skip: () => {} };
  const file = path.join(tmp(), 't.jsonl');
  const big = 'line of build output\n'.repeat(500);
  fs.writeFileSync(file, [
    { type: 'user', message: { content: 'run it' } },
    { type: 'assistant', message: { content: [{ type: 'text', text: 'Checking the logs.' }, { type: 'tool_use', id: 'a', name: 'Bash', input: { command: 'make' } }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'a', content: big }] } },
  ].map((o) => JSON.stringify(o)).join('\n'));
  await mineFile({ file, workspace: 'w', kind: 'main', session: 's' }, sink);
  assert.equal(trims.length, 1);
  assert.equal(trims[0].last_assistant_text, 'Checking the logs.');
});

test('finishTrim never rewrites an existing output file', () => {
  const out = tmp();
  fs.mkdirSync(path.join(out, 'outputs'));
  fs.writeFileSync(path.join(out, 'outputs', 'x.txt'), 'original');
  const row = finishTrim({ id: 'x', output: 'new text', next: { assistant_text: '', tool_calls: [] } }, out);
  assert.equal(fs.readFileSync(path.join(out, 'outputs', 'x.txt'), 'utf8'), 'original');
  assert.equal(row.output_file, 'outputs/x.txt');
});
