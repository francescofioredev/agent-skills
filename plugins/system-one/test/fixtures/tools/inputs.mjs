import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const FILES = join(dirname(fileURLToPath(import.meta.url)), 'files');
export const SAMPLE = join(FILES, 'sample.md');
export const REF_PNG = join(FILES, 'reference.png');
export const BUILT_PNG = join(FILES, 'built.png');

export const NEEDLE_LINE = 401;
export function log600() {
  const lines = [];
  for (let i = 1; i <= 600; i++) {
    const t = `2026-11-30T10:${String(Math.floor(i / 60) % 60).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}Z`;
    lines.push(
      i === NEEDLE_LINE
        ? `${t} ERROR uploader upload of report.csv failed: disk quota exceeded on /var/data`
        : `${t} INFO worker-${i % 4} processed batch ${i} in ${20 + ((i * 7) % 30)} ms`,
    );
  }
  return lines.join('\n');
}

export const findIn = {
  hit: { path: SAMPLE, query: 'Which port does the service listen on?' },
  miss: { path: SAMPLE, query: 'What is the name of the company CEO?' },
  log: { query: 'Why did the upload fail?' },
  error: { path: SAMPLE, query: 'Where are the payment rows stored?' },
};

export const judge = {
  noul: { question: 'Did the deploy succeed?', text: 'Deploy 4812 to production finished at 14:02. All 12 pods are healthy and the smoke tests passed.' },
  choice: {
    kind: 'choice',
    question: 'Which part of the system is the bug in?',
    text: 'Bug report: saving an order shows "duplicate key value violates unique constraint orders_pkey" and nothing is written.',
    options: ['database', 'frontend', 'network'],
  },
  score: {
    kind: 'score',
    question: 'How positive is this review?',
    text: 'The room was spotless and the staff were lovely, but the street noise kept us awake every night.',
    levels: ['negative', 'mixed', 'positive'],
  },
  image: { question: 'Is the image mostly red?', images: [REF_PNG] },
  imageError: { question: 'Is the image mostly blue?', images: [REF_PNG] },
  error: { question: 'Was the release rolled back?', text: 'Release 7.2 was rolled back at 09:10 after error rates rose.' },
};

export const rerank = {
  query: 'how to rotate the API key',
  candidates: [
    { id: 'a', text: 'To rotate the API key, create a new key in Settings > Keys, deploy it, then revoke the old key.' },
    { id: 'b', text: 'The API returns 429 when you exceed 100 requests per minute.' },
    { id: 'c', text: 'Billing runs on the first day of each month.' },
    { id: 'd', text: 'Keys are shown once at creation; store them in your secret manager.' },
    { id: 'e', text: 'The office is closed on public holidays.' },
    { id: 'f', text: 'Webhook signatures use HMAC-SHA256 with your signing secret.' },
    { id: 'g', text: 'Our API key format starts with sk_live_ for production.' },
    { id: 'h', text: 'Use pagination cursors to list more than 100 items.' },
  ],
  errorQuery: 'how to delete an account',
};

export const verify = {
  exact: { path: SAMPLE, quote: 'The service listens on port 8443 over TLS' },
  supports: { path: SAMPLE, quote: 'backups are kept for a month' },
  contradicts: { path: SAMPLE, quote: 'Rows are never deleted', claim: 'a refund deletes the original payment row' },
  error: { path: SAMPLE, quote: 'payments above 50,000 euros are rejected' },
};

const FIELDS = {
  vendor: { type: 'text', instructions: 'Who issued the invoice' },
  total: { type: 'number', instructions: 'Invoice total' },
  due: { type: 'date', instructions: 'Payment due date' },
};
export const extract = {
  ok: { text: 'Invoice 2026-118 from Acme Srl, total 1,250.00 EUR, due 2026-12-15.', fields: FIELDS },
  weak: { text: 'Inv. 77 - Rossi & Figli - EUR 980 - pay by end of next month', fields: FIELDS, reference_date: '2026-12-01' },
  error: { text: 'Invoice 9 from Beta Spa, total 40.00 EUR, due 2027-01-10.', fields: FIELDS },
};
const FAILING = Array.from({ length: 12 }, (_, i) => `  x case ${i + 1} fails`).join('\n');
const LIST = { type: 'list', items: 'text', instructions: 'Names of the failing tests' };
export const extractList = {
  uncapped: { text: `FAIL src/a.test.ts\n${FAILING}\nTests: 12 failed, 40 total`, fields: { failed: LIST } },
  wide: { text: `FAIL src/b.test.ts\n${FAILING}\nTests: 12 failed, 41 total`, fields: { failed: { ...LIST, max_items: 20 } } },
};

const NOW = 1796112000;
function windowRows(now, resetsAt, start, rate) {
  const rows = [];
  for (let ts = resetsAt - 5 * 3600; ts <= now; ts += 900) {
    rows.push({ ts, window: 'five_hour', used_percentage: Math.round(start + (rate * (ts - (resetsAt - 5 * 3600))) / 3600), resets_at: resetsAt, account: 'test' });
  }
  return rows;
}
export const forecast = {
  ok: { window: 'five_hour', now: NOW, samples: windowRows(NOW, NOW + 7200, 2, 12) },
  error: { window: 'five_hour', now: NOW + 600, samples: windowRows(NOW + 600, NOW + 7200, 2, 12) },
};

export const compare = {
  ok: { reference: REF_PNG, built: BUILT_PNG },
  error: { reference: REF_PNG, built: REF_PNG, elements: [] },
  named: { reference: REF_PNG, built: BUILT_PNG, elements: ['red square', 'caption'] },
  none: { reference: REF_PNG, built: BUILT_PNG, elements: [] },
};
