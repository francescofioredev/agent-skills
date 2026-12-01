// Records the live Jev fixtures: SYSTEM_ONE_TRANSPORT=record node test/tools/record.mjs
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.env.SYSTEM_ONE_TRANSPORT !== 'record') {
  console.error('set SYSTEM_ONE_TRANSPORT=record');
  process.exit(2);
}
process.env.SYSTEM_ONE_FIXTURES ||= join(dirname(fileURLToPath(import.meta.url)), '../fixtures/tools/providers');

const tool = async (name) => (await import(`../../server/tools/${name}.mjs`)).default;
const I = await import('../fixtures/tools/inputs.mjs');

const runs = [
  ['find_in', I.findIn.hit],
  ['find_in', I.findIn.miss],
  ['find_in', { ...I.findIn.log, text: I.log600() }],
  ['judge', I.judge.noul],
  ['judge', I.judge.choice],
  ['judge', I.judge.score],
  ['rerank', I.rerank],
  ['verify_quote', I.verify.supports],
  ['verify_quote', I.verify.contradicts],
];
for (const [name, args] of runs) {
  const out = await (await tool(name)).handler(args);
  console.log(`${name.padEnd(13)} ${JSON.stringify(out).slice(0, 220)}`);
}
