export default {
  name: 'echo',
  description: 'Echo the arguments back.',
  inputSchema: { type: 'object', properties: { text: { type: 'string' } } },
  handler: async (args, ctx) => ({ ok: true, text: args.text, feature: ctx.feature }),
};
