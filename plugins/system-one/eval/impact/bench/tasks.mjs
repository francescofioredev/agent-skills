// The benchmark: synthetic fixtures, a prompt and a grader per task.
import * as F from './fixtures.mjs';

const END = 'Use only the files in the current directory. End your reply with one line: ANSWER: <your answer>.';
const copy = (from) => ({ copy: from });

const log = (id, seed, cause, symptom, what, spec) => ({
  id, type: 'log', what,
  files: () => ({ 'service.log': F.serviceLog({ seed, cause, symptom }) }),
  prompt: `service.log covers one day of a backend service. Errors start partway through. What is the root cause? Name the first failing component and why it failed. ${END}`,
  grade: spec,
});

const design = (id, built, what, spec) => ({
  id, type: 'design', what,
  files: () => ({ 'design.png': copy('landing-ref.png'), 'built.png': copy(built) }),
  prompt: `design.png is the approved design of a landing page and built.png is a screenshot of the page as built. List every visible difference between them. ${END}`,
  grade: spec,
});

const issueFile = () => F.issues({
  seed: 7,
  plant: {
    14: { title: 'Android: login button does nothing on Pixel 7', state: 'open' },
    23: { title: 'exports: CSV export stops at 10,000 rows', body: 'Exporting a report with more than 10,000 rows gives a file that ends at exactly 10,000 rows.', state: 'open' },
    31: { title: 'sync: offline edits vanish after reconnect', body: 'Notes edited while offline are overwritten by the server copy when the device reconnects. The local changes cannot be recovered.', state: 'open' },
    38: { title: 'Sign-in fails on Android 15 after the latest update', state: 'open' },
    45: { title: 'sync: uploads stall for large workspaces', body: 'Sync stops and the client shows E_QUOTA_SYNC once the workspace reaches its storage limit.', state: 'open' },
    52: { title: 'iOS: login screen freezes after password reset', state: 'open' },
    57: { title: 'Quarterly report download is cut short', body: 'The downloaded CSV of the quarterly report has 10000 lines but the report has about 14k entries.', state: 'open' },
    66: { title: "Can't log in from the Android app with single sign-on", state: 'open' },
    71: { title: 'Android login crash on startup', state: 'closed' },
  },
});

const issue = (id, what, q, spec) => ({
  id, type: 'triage', what,
  files: () => ({ 'issues.json': issueFile() }),
  prompt: `issues.json is an export of a product's issue tracker. ${q} ${END}`,
  grade: spec,
});

const specFile = () => F.spec({
  seed: 11,
  facts: {
    52: ['52.7 Failed webhook deliveries are retried with exponential backoff, up to 6 attempts.'],
    87: ['87.7 Audit trail records are retained for 30 days and then deleted.'],
  },
});

const BASE = [
  log('log-pool', 101, 'ERROR [db] connection pool exhausted: 50/50 in use, max_pool_size reached', F.symptoms.dbwait,
    'log root cause: database connection pool exhausted, hidden among timeouts', { all: [/pool/], any: [/exhaust|max|50\/50|limit|full/] }),
  log('log-tls', 102, 'ERROR [payments-client] certificate verify failed: certificate has expired host=payments.internal', F.symptoms.payments,
    'log root cause: expired TLS certificate behind handshake failures', { all: [/cert/, /expir/] }),
  log('log-disk', 103, 'WARN  [host] filesystem /var 100% used, 0 bytes free', F.symptoms.queue,
    'log root cause: full disk behind queue publish failures', { all: [/disk|filesystem|space|ENOSPC/], any: [/full|100|no space|0 bytes|ENOSPC/] }),
  log('log-ttl', 104, 'INFO  [config] reloaded: CACHE_TTL=0 (was 300)', F.symptoms.stampede,
    'log root cause: a config reload set the cache TTL to zero', { all: [/ttl/] }),

  { id: 'extract-invoice', type: 'extract', what: 'PDF extraction: invoice number, total and due date',
    files: () => ({ 'invoice.pdf': copy('invoice.pdf') }),
    prompt: `Read invoice.pdf and report the invoice number, the total due and the due date. ${END}`,
    grade: { all: [/INV-2026-0417/, /4,?318\.60/, /2026-04-30|30 April 2026|April 30/] } },
  { id: 'extract-po', type: 'extract', what: 'PDF extraction: one line on page 3 of a purchase order plus the ship-to city',
    files: () => ({ 'purchase-order.pdf': copy('purchase-order.pdf') }),
    prompt: `In purchase-order.pdf, what quantity of SKU X-7741 is ordered, and to which city is the order shipped? ${END}`,
    grade: { all: [/\b260\b/, /basel/], none: [/zurich/] } },
  { id: 'extract-dashboard', type: 'extract', what: 'screenshot extraction: two KPIs from a dashboard',
    files: () => ({ 'dashboard.png': copy('dashboard.png') }),
    prompt: `dashboard.png is a screenshot of a metrics dashboard. What are the churn rate and the MRR shown? ${END}`,
    grade: { all: [/3\.2\s?%/, /48,?120/] } },
  { id: 'extract-settings', type: 'extract', what: 'screenshot extraction: two settings from a form',
    files: () => ({ 'settings.png': copy('settings.png') }),
    prompt: `settings.png is a screenshot of a settings page. What retention period and which data region are selected? ${END}`,
    grade: { all: [/18\s*months/, /europ|\bEU\b/] } },

  design('design-nav', 'landing-nav.png', 'design vs built: a missing navigation link', { all: [/pricing/] }),
  design('design-heading', 'landing-heading.png', 'design vs built: one changed word in the heading', { all: [/minute/, /second/] }),
  design('design-demo', 'landing-demo.png', 'design vs built: a missing secondary button', { all: [/demo/] }),
  design('design-cards', 'landing-cards.png', 'design vs built: a missing card and a changed button colour', { all: [/audit/, /colou?r|blue|green/] }),

  issue('triage-dup', 'issue triage: find the duplicate of a new issue worded differently',
    'Issue 57 was just filed. Which earlier issue does it duplicate? Answer with the number.', { all: [/\b23\b/] }),
  issue('triage-android', 'issue triage: list open issues on one topic, skipping a closed one and a decoy',
    'List the numbers of the open issues about logging in on Android.', { all: [/\b14\b/, /\b38\b/, /\b66\b/], none: [/\b71\b/, /\b52\b/] }),
  issue('triage-error', 'issue triage: map an error code to its issue',
    'A customer reports the error code E_QUOTA_SYNC. Which issue tracks it? Answer with the number.', { all: [/\b45\b/] }),
  issue('triage-dataloss', 'issue triage: find the data-loss issue by meaning, not keyword',
    'Which open issue describes users losing data? Answer with the number.', { all: [/\b31\b/] }),

  { id: 'choice-quote-no', type: 'choice', what: 'tool choice: check a claim against a long spec (contradicted)',
    files: () => ({ 'spec.md': specFile() }),
    prompt: `A colleague says spec.md requires audit trail records to be kept for 90 days. Does the spec support that claim? Answer yes or no, then the section number. ${END}`,
    grade: { all: [/\bno\b/], none: [/\byes\b/] } },
  { id: 'choice-quote-yes', type: 'choice', what: 'tool choice: check a claim against a long spec (supported)',
    files: () => ({ 'spec.md': specFile() }),
    prompt: `Does spec.md say that failed webhook deliveries are retried with exponential backoff, up to 6 attempts? Answer yes or no, then the section number. ${END}`,
    grade: { all: [/\byes\b/], none: [/\bno\b/] } },
  { id: 'choice-rerank', type: 'choice', what: 'tool choice: pick the one relevant note out of 41 that all share keywords',
    files: () => F.snippets({ seed: 13, answer: { 'notes/note-41.md': '# Key material\n\nThe signing service swaps in a fresh key pair every 90 days. The previous pair keeps verifying signatures for a week.\n' } }),
    prompt: `The notes/ folder holds team notes. Which note says how often the signing service rotates its keys, and what is the interval? ${END}`,
    grade: { all: [/note-41/, /90\s*days/] } },
  { id: 'choice-judge', type: 'choice', what: 'tool choice: classify 40 short tickets, with one decoy',
    files: () => ({ 'tickets.jsonl': F.tickets({ seed: 17, plant: {
      7: 'I was charged twice this month, please send the second payment back.',
      13: 'Cancel my plan and return what I paid for the unused months.',
      18: 'The refund policy page has a broken link.',
      22: 'You billed us after we cancelled. We want that money returned.',
      29: 'Please reverse the charge from 3 March, it was a mistake.',
      36: 'Our annual renewal went through by accident, can we get it reimbursed?',
    } }) }),
    prompt: `tickets.jsonl holds support tickets, one per line. Which tickets ask for money back? List their ids. ${END}`,
    grade: { all: [/T-07/, /T-13/, /T-22/, /T-29/, /T-36/], none: [/T-18/] } },

  { id: 'large-yaml', type: 'large', what: 'question over a large YAML file: one nested value',
    files: () => ({ 'services.yaml': F.servicesYaml({ seed: 19, plant: { name: 'ledger-sync', 'eu-west': 4500 } }) }),
    prompt: `In services.yaml, what is request_timeout_ms for the ledger-sync service in the eu-west region? ${END}`,
    grade: { all: [/4,?500/] } },
  { id: 'large-handbook', type: 'large', what: 'question over a long handbook with decoy sentences',
    files: () => ({ 'handbook.md': F.handbook({ seed: 23, plant: { 41: ['Escalation: an unacknowledged sev2 page goes to the engineering manager on call after 25 minutes.'] } }) }),
    prompt: `Per handbook.md, after how many minutes is an unacknowledged sev2 page escalated, and to whom? ${END}`,
    grade: { all: [/\b25\b/, /manager/] } },
  { id: 'large-events', type: 'large', what: 'question over a large CSV: first occurrence of a rare event',
    files: () => ({ 'events.csv': F.eventsCsv({ seed: 29, plant: [
      [41001, '2026-04-07T11:20:31Z,u-30517,plan_downgrade,business'],
      [20001, '2026-03-23T21:20:05Z,u-11873,plan_downgrade,team'],
      [5801, '2026-03-14T00:40:12Z,u-48213,plan_downgrade,team'],
    ] }) }),
    prompt: `events.csv is a product event log. Which user made the first plan_downgrade, and on what date? ${END}`,
    grade: { all: [/u-48213/, /2026-03-14|14 March|March 14/], none: [/u-11873|u-30517/] } },
  { id: 'large-catalog', type: 'large', what: 'question over a large JSON catalog: one price',
    files: () => ({ 'catalog.json': F.catalogJson({ seed: 31, plant: { sku: 'LMP-2210', item: { sku: 'LMP-2210', name: 'Brass floor lamp', prices: { retail: 89, outlet: 64.9, trade: 58.4 } } } }) }),
    prompt: `In catalog.json, what is the outlet price of the item with SKU LMP-2210? ${END}`,
    grade: { all: [/64[.,]90?\b/] } },
];

const shots = (dir, from, n) => () => Object.fromEntries(Array.from({ length: n }, (_, k) => {
  const f = `${from}-${String(k + 1).padStart(2, '0')}.png`;
  return [`${dir}/${f}`, copy(`hard/${f}`)];
}));

const minutesFile = () => F.minutes({ seed: 53, plant: {
  '2026-03-28': ['Rita said we will hold the refund rate below two percent through the end of the quarter.'],
  '2026-07-18': ['Rita said finance agreed to the new target: we will hold the refund rate below one percent through', 'the end of the year, and the team will report on it monthly.'],
} });

// Hard tier: inputs past Read's window, many images, hundreds of candidates, long documents.
const HARD = [
  { id: 'big-log-flag', type: 'big', what: 'big log: a flag rollout behind payment errors, among flag and payment noise',
    files: () => ({ 'service.log': F.serviceLog({ seed: 201, extra: F.flagNoise, lag: 300, at: 0.71,
      cause: 'INFO  [flags] payments.v2_router rollout 100% (was 5%)',
      symptom: (g) => `ERROR [payments] capture failed for order ${g.int(100000, 999999)}: upstream returned 502` }) }),
    prompt: `service.log covers one day of a backend service. Payment captures start failing partway through. What change caused it? ${END}`,
    grade: { all: [/v2_router|v2 router|v2-router/] } },
  { id: 'big-chats', type: 'big', what: 'big chat export: one account takeover told without the usual words, among 2,400 chats',
    files: () => ({ 'chats.jsonl': F.chats({ seed: 203, plant: { 1733: [
      'Someone signed in to my account from Lyon, I have never been there, and now my saved address is a flat I do not know.',
      'I am sorry to hear that, let me look into it.'] } }) }),
    prompt: `chats.jsonl holds support chats, one message per line. One chat describes what looks like an account takeover. Which chat id is it? ${END}`,
    grade: { all: [/C-01733/] } },
  { id: 'big-catalog-safety', type: 'big', what: 'big catalog: the one toy unsafe for under-3s, described without the usual warning',
    files: () => ({ 'products.jsonl': F.productLines({ seed: 205, plant: { sku: 'TOY-60417', name: 'Bright bead maze', price: 24.5,
      description: 'The small wooden beads can come loose from the wire. Keep away from babies and toddlers.' } }) }),
    prompt: `products.jsonl is a toy catalog, one product per line. Which product must not be given to children under three? Answer with the SKU. ${END}`,
    grade: { all: [/TOY-60417/] } },

  { id: 'images-odd-build', type: 'images', what: '12 checkout screenshots: the one with a different shipping charge',
    files: shots('screens', 'checkout', 12),
    prompt: `screens/ holds 12 screenshots of the checkout page from 12 test orders. Shipping should cost the same on every one. Which screenshot shows a different shipping charge, and what is it? ${END}`,
    grade: { all: [/08/, /4[.,]50/] } },
  { id: 'images-error-rate', type: 'images', what: '12 dashboard screenshots: highest error rate, not highest error count',
    files: shots('dashboards', 'region', 12),
    prompt: `dashboards/ holds one screenshot of edge traffic per region. Which region has the highest error rate, errors divided by requests? ${END}`,
    grade: { all: [/oslo/], none: [/frankfurt/] } },
  { id: 'images-receipts', type: 'images', what: '15 receipt screenshots: which were paid in cash, with a cashback decoy',
    files: shots('receipts', 'receipt', 15),
    prompt: `receipts/ holds 15 receipt screenshots. Which receipts were paid in cash? List the file numbers. ${END}`,
    grade: { all: [/\b0?4\b/, /\b0?9\b/, /\b13\b/], none: [/\b11\b/] } },

  { id: 'many-notes', type: 'many', what: 'pick the one relevant note out of 250, worded without the query words',
    files: () => F.notes({ seed: 207, plant: { 'notes/note-173.md': '# Partner callbacks\n\nOutgoing callbacks to partners carry an HMAC header. The shared value behind it is swapped for a new one every 45 days, with a two-day overlap.\n' } }),
    prompt: `The notes/ folder holds 250 team notes. Which note says how often the signing secret for outgoing webhooks is rotated, and what is the interval? ${END}`,
    grade: { all: [/note-173/, /45/] } },
  { id: 'many-dupes', type: 'many', what: 'find all three paraphrased duplicates among 300 issues, with two near decoys',
    files: () => ({ 'issues.json': F.issues({ seed: 209, n: 300, plant: {
      41: { title: 'Billing documents for Switzerland display a euro sign instead of CHF', state: 'open' },
      117: { title: 'Downloaded invoice uses the EUR symbol although the account currency is Swiss franc', state: 'open' },
      150: { title: 'Invoice PDF shows the wrong VAT rate for Swiss customers', state: 'open' },
      203: { title: 'CH customers: currency sign on the invoice file is wrong', state: 'open' },
      222: { title: 'Invoice PDF uses the wrong font for Swiss customers', state: 'open' },
      288: { title: 'Invoice PDF shows wrong currency symbol for Swiss customers', body: 'Customers billed in CHF get invoices with a € sign.', state: 'open' },
    } }) }),
    prompt: `issues.json is an export of a product's issue tracker. Issue 288 was just filed. Which earlier issues report the same problem? List all their numbers. ${END}`,
    grade: { all: [/\b41\b/, /\b117\b/, /\b203\b/], none: [/\b150\b/, /\b222\b/] } },
  { id: 'many-tickets', type: 'many', what: 'classify 200 tickets: five full outages worded differently, three decoys',
    files: () => ({ 'tickets.jsonl': F.tickets({ seed: 211, n: 200, pad: 3, plant: {
      12: 'Nothing loads for any of us, the whole site is down since 9:00.',
      33: 'The dashboard is slow to load in the afternoon.',
      58: 'Every user in our company gets a 503 error, we cannot work at all.',
      84: 'One of our users cannot log in, the others are fine.',
      97: 'Your service is completely unreachable from all our offices.',
      120: 'Where can I find your status page?',
      141: 'None of our 40 staff can open the app, it just times out for everyone.',
      176: 'API and web both return errors for every request we make.',
    } }) }),
    prompt: `tickets.jsonl holds support tickets, one per line. Which tickets report a full outage, where the service is down for everyone at that customer? List their ids. ${END}`,
    grade: { all: [/T-012/, /T-058/, /T-097/, /T-141/, /T-176/], none: [/T-033/, /T-084/, /T-120/] } },

  { id: 'doc-quote-no', type: 'doc', what: 'check a claim against a long contract PDF (contradicted)',
    files: () => ({ 'contract.pdf': copy('hard/contract.pdf') }),
    prompt: `A colleague says contract.pdf requires the Supplier to notify a Personal Data Breach within 72 hours. Does the contract support that claim? Answer yes or no, then the clause number and the period the contract actually states. ${END}`,
    grade: { all: [/\bno\b/, /24/], none: [/\byes\b/] } },
  { id: 'doc-claim-yes', type: 'doc', what: 'check a paraphrased claim against a long contract PDF (supported)',
    files: () => ({ 'contract.pdf': copy('hard/contract.pdf') }),
    prompt: `Does contract.pdf let the Customer end the agreement without giving a reason, on three months' notice? Answer yes or no, then the clause number. ${END}`,
    grade: { all: [/\byes\b/, /14\.3/], none: [/\bno\b/] } },
  { id: 'doc-split-quote', type: 'doc', what: 'verify a quote that the file wraps across two lines, with a near decoy',
    files: () => ({ 'minutes.md': minutesFile() }),
    prompt: `A board member recalls that someone said "we will hold the refund rate below one percent through the end of the year". Do minutes.md record that exact sentence? Answer yes or no, then the meeting date. ${END}`,
    grade: { all: [/\byes\b/, /2026-07-18|18 July|July 18/], none: [/\bno\b/, /2026-03-28/] } },
];

export const TASKS = [...BASE.map((t) => ({ ...t, tier: 'base' })), ...HARD.map((t) => ({ ...t, tier: 'hard' }))];

export const TYPES = ['log', 'extract', 'design', 'triage', 'choice', 'large', 'big', 'images', 'many', 'doc'];
export const taskById = (id) => TASKS.find((t) => t.id === id);
