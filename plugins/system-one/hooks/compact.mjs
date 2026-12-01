import { runHook } from '../lib/hook.mjs';

await runHook('compact', () => ({ action: 'none' }));
