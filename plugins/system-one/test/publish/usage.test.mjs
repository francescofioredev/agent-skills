import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { appendSample, readSamples, usageLogPath } from '../../lib/usage.mjs';

const SNIPPET = fileURLToPath(new URL('../../scripts/statusline-usage.mjs', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'system-one-usage-'));
after(() => rmSync(dir, { recursive: true, force: true }));

function withEnv(env, fn) {
  const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  for (const [k, v] of Object.entries(env)) (v === undefined ? delete process.env[k] : (process.env[k] = v));
  try {
    return fn();
  } finally {
    for (const [k, v] of Object.entries(saved)) (v === undefined ? delete process.env[k] : (process.env[k] = v));
  }
}

const lines = (p) => readFileSync(p, 'utf8').trim().split('\n').map((l) => JSON.parse(l));

test('usageLogPath: env, then the plugin option, then the default under home', () => {
  withEnv({ SYSTEM_ONE_USAGE_LOG: '/a/env.jsonl', CLAUDE_PLUGIN_OPTION_USAGE_LOG: '/a/opt.jsonl' }, () =>
    assert.equal(usageLogPath(), '/a/env.jsonl'),
  );
  withEnv({ SYSTEM_ONE_USAGE_LOG: undefined, CLAUDE_PLUGIN_OPTION_USAGE_LOG: '/a/opt.jsonl' }, () =>
    assert.equal(usageLogPath(), '/a/opt.jsonl'),
  );
  withEnv({ SYSTEM_ONE_USAGE_LOG: undefined, CLAUDE_PLUGIN_OPTION_USAGE_LOG: '', HOME: '/h' }, () =>
    assert.equal(usageLogPath(), join('/h', '.claude', 'system-one', 'usage.jsonl')),
  );
});

test('appendSample writes on change only, per account and window', () => {
  const log = join(dir, 'lib', 'usage.jsonl');
  const row = { ts: 100, account: 'a', window: 'five_hour', used_percentage: 10, resets_at: 2000 };
  assert.equal(appendSample(row, log), true);
  assert.equal(appendSample({ ...row, ts: 101 }, log), false);
  assert.equal(appendSample({ ...row, ts: 102, account: 'b' }, log), true);
  assert.equal(appendSample({ ...row, ts: 103, window: 'seven_day' }, log), true);
  assert.equal(appendSample({ ...row, ts: 104, used_percentage: 12 }, log), true);
  assert.equal(appendSample({ ...row, ts: 105, used_percentage: 12, resets_at: 3000 }, log), true);
  assert.equal(appendSample({ ...row, window: 'daily' }, log), false);
  assert.equal(appendSample({ ...row, used_percentage: '12' }, log), false);
  assert.deepEqual(
    readSamples(log).map((r) => r.ts),
    [100, 102, 103, 104, 105],
  );
  assert.deepEqual(Object.keys(readSamples(log)[0]), ['ts', 'account', 'window', 'used_percentage', 'resets_at']);
});

test('readSamples returns null for a missing file and skips bad lines', () => {
  assert.equal(readSamples(join(dir, 'missing.jsonl')), null);
  const p = join(dir, 'mixed.jsonl');
  writeFileSync(p, '{"ts":1}\nnot json\n\n{"ts":2}\n');
  assert.deepEqual(readSamples(p), [{ ts: 1 }, { ts: 2 }]);
});

function runSnippet(stdin, env) {
  return spawnSync(process.execPath, [SNIPPET], {
    input: stdin,
    encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: dir, ...env },
  });
}

test('status-line snippet records rate_limits from stdin and prints nothing', () => {
  const log = join(dir, 'snippet', 'usage.jsonl');
  const input = JSON.stringify({
    model: { id: 'x' },
    rate_limits: {
      five_hour: { used_percentage: 42, resets_at: 1767225600 },
      seven_day: { used_percentage: 7.5, resets_at: 1767830400 },
    },
  });
  const r1 = runSnippet(input, { SYSTEM_ONE_USAGE_LOG: log, CLAUDE_CONFIG_DIR: join(dir, 'acct-one') });
  assert.equal(r1.status, 0);
  assert.equal(r1.stdout, '');
  const r2 = runSnippet(input, { SYSTEM_ONE_USAGE_LOG: log, CLAUDE_CONFIG_DIR: join(dir, 'acct-one') });
  assert.equal(r2.status, 0);
  const rows = lines(log);
  assert.equal(rows.length, 2);
  assert.deepEqual(
    rows.map(({ account, window, used_percentage, resets_at }) => ({ account, window, used_percentage, resets_at })),
    [
      { account: 'acct-one', window: 'five_hour', used_percentage: 42, resets_at: 1767225600 },
      { account: 'acct-one', window: 'seven_day', used_percentage: 7.5, resets_at: 1767830400 },
    ],
  );
  assert.ok(Number.isInteger(rows[0].ts));
  assert.deepEqual(readSamples(log), rows);
});

test('status-line snippet defaults to the home log and the default account', () => {
  const r = runSnippet(JSON.stringify({ rate_limits: { five_hour: { used_percentage: 1, resets_at: 5 } } }), {});
  assert.equal(r.status, 0);
  const rows = lines(join(dir, '.claude', 'system-one', 'usage.jsonl'));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].account, 'default');
});

test('status-line snippet stays silent on bad input', () => {
  for (const input of ['', 'not json', '{}', JSON.stringify({ rate_limits: null })]) {
    const r = runSnippet(input, { SYSTEM_ONE_USAGE_LOG: join(dir, 'bad', 'usage.jsonl') });
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '');
    assert.equal(r.stderr, '');
  }
});
