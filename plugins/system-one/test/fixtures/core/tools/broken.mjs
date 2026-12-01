export const name = 'broken';
export const description = 'Fail like a provider and like a bug.';
export async function handler(args) {
  if (args.throw) throw new Error('kaboom');
  return { ok: false, error: 'jev timeout: after 4000 ms' };
}
