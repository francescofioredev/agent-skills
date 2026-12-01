// Re-records the live Jev fixture: SYSTEM_ONE_TRANSPORT=record node test/core/record.mjs (spends about $0.00002).
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ask } from '../../lib/providers/jev.mjs';
import { jevInput } from '../fixtures/core/inputs.mjs';

if (process.env.SYSTEM_ONE_TRANSPORT !== 'record') {
  console.error('set SYSTEM_ONE_TRANSPORT=record');
  process.exit(2);
}
process.env.SYSTEM_ONE_FIXTURES ||= join(dirname(fileURLToPath(import.meta.url)), '../fixtures/core/providers');
const r = await ask({ ...jevInput, feature: 'record' });
console.log(JSON.stringify({ ok: r.ok, error: r.error, usage: r.usage, usd: r.usd, ms: r.ms }));
process.exit(r.ok ? 0 : 1);
