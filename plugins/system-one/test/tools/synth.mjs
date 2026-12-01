// Writes the synthetic fixtures: Clairic and Clef (no Cloudflare account) and the provider-error cases.
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(here, '../fixtures/tools/providers');
process.env.SYSTEM_ONE_TRANSPORT = 'record';
process.env.SYSTEM_ONE_FIXTURES = FIXTURES;
process.env.SYSTEM_ONE_DATA = mkdtempSync(join(tmpdir(), 's1-synth-'));
process.env.CLOUDFLARE_ACCOUNT_ID = 'synthetic';
process.env.CLOUDFLARE_API_TOKEN = 'synthetic';
process.env.TYPESAFE_API_KEY = 'synthetic';
delete process.env.CLAUDE_PLUGIN_DATA;

let mode = 'ok';

function answer(key, q, body) {
  // Red vs blue squares: only the colour differs; aspect nouls read true as "they match".
  // Elements: the caption and footer are on neither image; the red square changed colour.
  const shows = /^The screenshot shows "(.*)"\.$/.exec(q.instructions || '')?.[1];
  if (shows) return { type: 'noul', noul: ['caption', 'footer'].includes(shows) ? 0.05 : 0.93 };
  if (String(q.instructions).startsWith('The element "red square"')) return { type: 'noul', noul: 0.1 };
  if (q.type === 'noul') return { type: 'noul', noul: { answer: 0.92, colour: 0.08, missing_content: 0.05, extra_content: 0.05 }[key] ?? 0.9 };
  const keys = Object.keys(q.criteria || {});
  if (q.type === 'choice') {
    const probabilities = Object.fromEntries(keys.map((k, i) => [k, i === 0 ? 0.85 : 0.15 / (keys.length - 1)]));
    return { type: 'choice', choice: keys[0], confidence: 0.85, probabilities };
  }
  if (q.type === 'score') {
    const probabilities = Object.fromEntries(keys.map((_, i) => [String(i), i === 1 ? 0.7 : 0.3 / (keys.length - 1)]));
    return { type: 'score', score: 1, confidence: 0.7, legend: Object.fromEntries(keys.map((k, i) => [String(i), k])), probabilities };
  }
  const weak = mode === 'weak' && body.model === 'clairic-flash';
  const rossi = String(body.state).includes('Rossi');
  const base = { valid: !weak, complete: true, p_null: 0.02, confidence: weak ? 0.3 : 0.93 };
  if (q.type === 'object') return { type: 'object', value: rossi ? { vendor: 'Rossi & Figli', total: 980 } : { vendor: 'Acme Srl', total: 1250 }, ...base };
  if (q.type === 'list') {
    const names = String(body.state).split('\n').filter((l) => l.startsWith('  x ')).map((l) => l.slice(4));
    return { type: 'list', value: names.slice(0, q.max_items ?? names.length), ...base };
  }
  if (q.type === 'date') return { type: 'date', value: rossi ? '2027-01-31' : '2026-12-15', ...base };
  if (q.type === 'forecast') {
    const last = Number(String(body.state).trim().split('\n').at(-1));
    return { type: 'forecast', value: Array.from({ length: q.horizon }, (_, i) => Math.round(last + 3.1 * (i + 1))), ...base };
  }
  return { type: q.type, value: null, ...base };
}

globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body);
  const cf = String(url).includes('cloudflare');
  if (mode === 'error') {
    const err = cf ? { result: null, success: false, errors: [{ code: 3043, message: 'synthetic provider error' }], messages: [] } : { detail: 'synthetic provider error' };
    return new Response(JSON.stringify(err), { status: 500 });
  }
  const qs = body.questions || body.fields;
  const answers = Object.fromEntries(Object.entries(qs).map(([k, q]) => [k, answer(k, q, body)]));
  const usage = { input_tokens: Math.ceil(init.body.length / 4), output_tokens: 8 * Object.keys(qs).length };
  const r = { model: body.model, answers, usage };
  const json = cf ? { result: { ...r, truncated: false }, success: true, errors: [], messages: [] } : r;
  return new Response(JSON.stringify(json), { status: 200 });
};

const tool = async (name) => (await import(`../../server/tools/${name}.mjs`)).default;
const I = await import('../fixtures/tools/inputs.mjs');
const start = Date.now() - 1000;

const runs = [
  ['ok', 'extract', I.extract.ok],
  ['weak', 'extract', I.extract.weak],
  ['error', 'extract', I.extract.error],
  ['ok', 'extract', I.extractList.uncapped],
  ['ok', 'extract', I.extractList.wide],
  ['ok', 'forecast', I.forecast.ok],
  ['error', 'forecast', I.forecast.error],
  ['ok', 'judge', I.judge.image],
  ['error', 'judge', I.judge.imageError],
  ['ok', 'compare_screens', I.compare.ok],
  ['ok', 'compare_screens', I.compare.named],
  ['ok', 'compare_screens', I.compare.none],
  ['error', 'compare_screens', I.compare.error],
  ['error', 'find_in', I.findIn.error],
  ['error', 'judge', I.judge.error],
  ['error', 'rerank', { query: I.rerank.errorQuery, candidates: I.rerank.candidates }],
  ['error', 'verify_quote', I.verify.error],
];
for (const [m, name, args] of runs) {
  mode = m;
  const out = await (await tool(name)).handler(args);
  const text = JSON.stringify(out).slice(0, 160);
  console.log(`${m.padEnd(5)} ${name.padEnd(15)} ${text}`);
}

const added = readdirSync(FIXTURES).filter((f) => statSync(join(FIXTURES, f)).mtimeMs >= start);
for (const f of added) {
  const p = join(FIXTURES, f);
  const fx = JSON.parse(readFileSync(p, 'utf8'));
  writeFileSync(p, `${JSON.stringify({ synthetic: true, ...fx }, null, 2)}\n`);
}
console.log(`${added.length} synthetic fixtures`);
