import { runHook } from '../lib/hook.mjs';

await runHook('stop', () => ({ action: 'none' }));
