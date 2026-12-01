import { runHook } from '../lib/hook.mjs';

await runHook('router', () => ({ action: 'none' }));
