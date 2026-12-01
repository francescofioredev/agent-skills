import { runHook } from '../../../../lib/hook.mjs';

await runHook('router', (input, ctx) => {
  ctx.log({ seen: input.prompt ?? null });
  return {
    action: 'inject',
    output: { hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: 'hint' } },
  };
});
