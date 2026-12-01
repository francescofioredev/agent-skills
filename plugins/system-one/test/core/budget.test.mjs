import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

process.env.SYSTEM_ONE_DATA = mkdtempSync(join(tmpdir(), 'so-budget-'));
delete process.env.CLAUDE_PLUGIN_DATA;
process.env.SYSTEM_ONE_DAILY_USD = '0.01';

const { allow, spentToday } = await import('../../lib/budget.mjs');
const { logCall } = await import('../../lib/log.mjs');

test('budget allows under the cap and stops at it', () => {
  assert.equal(spentToday(), 0);
  assert.equal(allow('router'), true);
  logCall({ feature: 'router', provider: 'jev', model: 'jev-1.14.0', ms: 10, usd: 0.006, ok: true });
  assert.equal(allow('router'), true);
  logCall({ feature: 'trim', provider: 'jev', model: 'jev-1.14.0', ms: 10, usd: 0.004, ok: true });
  assert.ok(Math.abs(spentToday() - 0.01) < 1e-12);
  assert.equal(allow('router'), false, 'spend equal to the cap stops');
  assert.equal(allow('screen'), false, 'the cap is shared by hook features');
});

test('tool and eval spend does not count against the hook cap', () => {
  const before = spentToday();
  logCall({ feature: 'eval', provider: 'jev', model: 'jev-1.14.0', ms: 10, usd: 5, ok: true });
  assert.equal(spentToday(), before);
});
