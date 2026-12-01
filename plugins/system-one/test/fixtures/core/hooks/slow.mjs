import { runHook } from '../../../../lib/hook.mjs';

await runHook('router', () => new Promise((r) => setTimeout(() => r({ action: 'inject', output: 'late' }), 5000)), {
  timeoutMs: 100,
});
