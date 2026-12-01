import { runHook } from '../lib/hook.mjs';

await runHook('trim', () => ({ action: 'none' }));
