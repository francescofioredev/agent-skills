import assert from 'node:assert/strict';
import { test } from 'node:test';
import { redact, redactDeep, secretSource } from '../../lib/redact.mjs';

// Fake values are built at runtime so no secret-shaped literal sits in the repo.
const fake = (prefix, n, ch = 'a') => `${prefix}${ch.repeat(n)}`;

const CASES = [
  ['private key', `-----BEGIN RSA PRIVATE KEY-----\n${'Q'.repeat(40)}\n-----END RSA PRIVATE KEY-----`, '[REDACTED PRIVATE KEY]'],
  ['bearer', `Authorization: Bearer ${fake('', 24, 'z')}`, 'Bearer [REDACTED]'],
  ['basic', `Basic ${fake('', 16, 'Y')}`, 'Basic [REDACTED]'],
  ['openai style', `key ${fake('sk-', 24)}`, 'key [REDACTED]'],
  ['github token', `push ${fake('ghp_', 36)}`, 'push [REDACTED]'],
  ['slack token', `slack ${fake('xoxb-', 20, '1')}`, 'slack [REDACTED]'],
  ['aws key id', `id ${fake('AKIA', 16, 'B')}`, 'id [REDACTED]'],
  ['env assignment', `API_KEY=${fake('', 12, 'v')}`, 'API_KEY=[REDACTED]'],
  ['json field', `{"client_secret": "${fake('', 10, 'w')}"}`, '{"client_secret": "[REDACTED]"}'],
  ['password colon', `password: ${fake('', 8, 'p')}`, 'password: [REDACTED]'],
];

for (const [name, input, want] of CASES) {
  test(`redact masks ${name}`, () => {
    const r = redact(input);
    assert.ok(r.text.includes(want), `${r.text} should include ${want}`);
    assert.ok(r.hits >= 1);
  });
}

test('redact leaves ordinary text and comparisons alone', () => {
  for (const s of ['npm test failed in 3 files', 'if (token === null) return', 'const keys => map']) {
    assert.deepEqual(redact(s), { text: s, hits: 0 });
  }
  assert.deepEqual(redact(42), { text: 42, hits: 0 });
});

test('redactDeep walks objects and arrays', () => {
  const r = redactDeep({ cmd: 'ls', env: [`TOKEN=${fake('', 12, 't')}`], n: 3 });
  assert.deepEqual(r.value, { cmd: 'ls', env: ['TOKEN=[REDACTED]'], n: 3 });
  assert.equal(r.hits, 1);
});

test('secretSource flags reads of secret files', () => {
  for (const s of [
    { command: 'cat .env' },
    { file_path: 'app/.env.local' },
    { command: 'cat ~/.config/typesafe/api_key' },
    { command: 'security find-generic-password -s x' },
    { file_path: 'certs/server.pem' },
    { file_path: 'deploy.key' },
    { command: 'cat ~/.ssh/id_ed25519' },
    { command: 'cat ~/.netrc' },
  ]) {
    assert.equal(secretSource(s), true, JSON.stringify(s));
  }
  for (const s of [{ command: 'npm test' }, { file_path: 'src/environment.ts' }, { command: 'git status' }]) {
    assert.equal(secretSource(s), false, JSON.stringify(s));
  }
});
