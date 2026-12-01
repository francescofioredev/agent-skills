import { run } from '../../lib/providers/clairic.mjs';
import { dataUrl, fail, providerError, readSource, round } from './_shared/io.mjs';

const LOW_CONFIDENCE = 0.5;
// An uncapped list reserves about 30 item slots: ~4.7k schema tokens, against ~1.6k for 10.
export const LIST_ITEMS = 10;
const RECORD = 'record';
const BATCHABLE_TYPES = new Set(['text', 'number', 'boolean', 'enum']);
const BATCHABLE_KEYS = new Set(['type', 'instructions', 'enum']);
const isCredError = (e) => /^\w+ credentials: /.test(String(e));

// Plain scalar fields travel as one object field: one generation instead of one per field.
export function batchFields(fields) {
  const names = Object.keys(fields);
  const plain = names.filter((n) => BATCHABLE_TYPES.has(fields[n]?.type) && Object.keys(fields[n]).every((k) => BATCHABLE_KEYS.has(k)));
  if (plain.length < 2 || names.includes(RECORD)) return { fields, batched: [] };
  const out = {
    [RECORD]: {
      type: 'object',
      instructions: 'The requested fields, each read from the input.',
      properties: Object.fromEntries(plain.map((n) => [n, fields[n]])),
    },
  };
  for (const n of names) if (!plain.includes(n)) out[n] = fields[n];
  return { fields: out, batched: plain };
}

export function capLists(fields) {
  const out = {};
  for (const [n, f] of Object.entries(fields)) out[n] = f?.type === 'list' && f.max_items == null ? { ...f, max_items: LIST_ITEMS } : f;
  return out;
}

function weak(result, answers) {
  if (result?.truncated) return 'truncated';
  for (const [name, a] of Object.entries(answers)) {
    if (a?.valid === false) return `invalid ${name}`;
    if (a?.confidence != null && Number(a.confidence) < LOW_CONFIDENCE) return `low confidence ${name}`;
  }
  return null;
}

function report(a, extra = {}) {
  const out = { value: a?.value ?? null, p_null: round(a?.p_null), confidence: round(a?.confidence), ...extra };
  // A guess only travels with the p_null that says how far to trust it.
  if (out.value == null && a?.guess != null) out.guess = a.guess;
  if (a?.failure_reason) out.failure_reason = a.failure_reason;
  for (const k of ['p_nulls', 'confidences', 'mean', 'median', 'p10', 'p90']) if (a?.[k] != null) out[k] = a[k];
  return out;
}

export default {
  name: 'extract',
  description:
    'Pull typed fields (text, number, date, boolean, enum, object, list...) out of text, a PDF or screenshots with Clairic. Each field comes back with value, p_null and confidence; a null value or low confidence means read the source yourself. A list without max_items is capped at 10 items; capped: true means rerun with a higher max_items. Not for multi-step reasoning or arithmetic.',
  inputSchema: {
    type: 'object',
    properties: {
      fields: {
        type: 'object',
        description: 'Map of field name to a Clairic field spec, e.g. {"total": {"type": "number", "instructions": "Invoice total"}}.',
        additionalProperties: { type: 'object', properties: { type: { type: 'string' } }, required: ['type'] },
      },
      text: { type: 'string', description: 'Text to read.' },
      path: { type: 'string', description: 'Text file to read.' },
      images: { type: 'array', items: { type: 'string' }, maxItems: 4, description: 'Image paths (png, jpeg, webp).' },
      documents: { type: 'array', items: { type: 'string' }, maxItems: 4, description: 'PDF paths.' },
      reference_date: { type: 'string', description: 'ISO date that relative dates resolve against.' },
    },
    required: ['fields'],
  },
  async handler(args, ctx = {}) {
    const feature = ctx.feature || 'extract';
    if (!args.fields || typeof args.fields !== 'object' || !Object.keys(args.fields).length) return fail('fields is empty');
    const images = [];
    const documents = [];
    for (const p of [...(args.images || []), ...(args.documents || [])]) {
      const d = dataUrl(p);
      if (!d.ok) return d;
      (d.mime === 'application/pdf' ? documents : images).push(d.url);
    }
    let state;
    if (args.text || args.path) {
      const src = readSource(args);
      if (!src.ok) return src;
      state = src.text;
    } else if (!images.length && !documents.length) return fail('give text, path, images or documents');

    const capped = capLists(args.fields);
    const { fields, batched } = batchFields(capped);
    const call = (model) => run({ state, fields, images, documents, reference_date: args.reference_date, feature, model, timeoutMs: 30000 });
    let usd = 0;
    let r = await call('clairic-flash');
    let fallback = null;
    if (!r.ok && isCredError(r.error)) return fail(`extract: ${providerError(r.error)}`);
    const why = r.ok ? weak(r.result, r.answers) : r.error;
    if (r.ok) usd += r.usd;
    if (why) {
      const second = await call('clairic');
      if (second.ok) {
        usd += second.usd;
        fallback = why;
        r = second;
      } else if (!r.ok) return fail(`extract: ${providerError(second.error)}`);
    }

    const out = {};
    for (const [name, a] of Object.entries(r.answers)) {
      if (name === RECORD && batched.length) {
        const shared = { p_null: round(a?.p_null), confidence: round(a?.confidence) };
        for (const n of batched) out[n] = { value: a?.value?.[n] ?? null, ...shared, batched: true };
      } else {
        const max = capped[name]?.max_items;
        out[name] = report(a, max != null ? { max_items: max } : {});
        if (max != null && Array.isArray(a?.value) && a.value.length >= max) out[name].capped = true;
      }
    }
    const res = { fields: out, model: r.model, usd: round(usd, 6) };
    if (fallback) res.fallback = fallback;
    if (r.result?.truncated) res.truncated = true;
    return res;
  },
};
