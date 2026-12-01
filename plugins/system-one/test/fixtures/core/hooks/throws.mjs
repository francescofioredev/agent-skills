import { runHook } from '../../../../lib/hook.mjs';

await runHook('router', () => {
  throw new Error('handler exploded');
});
