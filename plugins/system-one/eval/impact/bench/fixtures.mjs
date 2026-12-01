// Seeded generators for the benchmark's text fixtures and the HTML behind its rendered PDFs and PNGs.
import { mulberry32 } from '../metrics.mjs';

const rng = (seed) => {
  const r = mulberry32(seed);
  return {
    r,
    int: (a, b) => a + Math.floor(r() * (b - a + 1)),
    pick: (xs) => xs[Math.floor(r() * xs.length)],
    hex: (n) => Array.from({ length: n }, () => '0123456789abcdef'[Math.floor(r() * 16)]).join(''),
  };
};

const iso = (ms) => new Date(ms).toISOString();

// A day of service logs: background noise, benign errors, one root cause and the symptoms it causes.
export function serviceLog({ seed, lines = 16000, cause, symptom, at = 0.62, start = '2026-03-04T06:00:00Z', extra = [], lag = 0 }) {
  const g = rng(seed);
  const routes = ['GET /api/orders', 'POST /api/orders', 'GET /api/orders/:id', 'GET /api/customers/:id', 'POST /api/payments', 'GET /healthz', 'GET /api/catalog'];
  const comps = ['http', 'worker', 'scheduler', 'cache', 'db', 'queue'];
  const noise = [
    () => `INFO  [http] ${g.pick(routes)} 200 ${g.int(4, 180)}ms req=${g.hex(8)}`,
    () => `DEBUG [${g.pick(comps)}] tick ${g.hex(6)} ok`,
    () => `INFO  [worker] job ${g.hex(10)} done in ${g.int(20, 900)}ms`,
    () => `INFO  [scheduler] next run in ${g.int(5, 60)}s`,
    () => `WARN  [db] slow query ${g.int(1000, 2400)}ms table=orders`,
    () => `ERROR [metrics] push to collector failed: timeout after 5s (will retry)`,
    () => `WARN  [cache] miss ratio ${g.int(8, 19)}% over last minute`,
  ];
  noise.push(...extra.map((f) => () => f(g)));
  const weights = [40, 25, 15, 8, 4, 4, 4, ...extra.map(() => 3)];
  const total = weights.reduce((a, b) => a + b, 0);
  const t0 = Date.parse(start);
  const step = (18 * 3600 * 1000) / lines;
  const causeAt = Math.floor(lines * at);
  const out = [];
  for (let i = 0; i < lines; i++) {
    const ts = iso(t0 + i * step + g.int(0, Math.floor(step / 2)));
    if (i === causeAt) { out.push(`${ts} ${cause}`); continue; }
    if (i > causeAt + lag && g.r() < 0.18) { out.push(`${ts} ${symptom(g)}`); continue; }
    let x = g.r() * total;
    let k = 0;
    while ((x -= weights[k]) > 0) k++;
    out.push(`${ts} ${noise[k]()}`);
  }
  return out.join('\n') + '\n';
}

export const symptoms = {
  upstream: (g) => `ERROR [http] POST /api/orders 503 ${g.int(3000, 30000)}ms req=${g.hex(8)} upstream unavailable`,
  dbwait: (g) => `ERROR [db] acquire connection timed out after ${g.int(5, 30)}s req=${g.hex(8)}`,
  payments: (g) => `ERROR [worker] payment capture failed for order ${g.int(100000, 999999)}: handshake failure`,
  queue: (g) => `ERROR [queue] publish failed: ENOSPC req=${g.hex(8)}`,
  stampede: (g) => `WARN  [db] connections ${g.int(180, 200)}/200, cache hit ratio ${g.int(0, 3)}%`,
};

// Synthetic tracker issues; `plant` overrides or adds issues by number.
export function issues({ seed, n = 80, plant = {} }) {
  const g = rng(seed);
  const areas = ['search', 'billing', 'notifications', 'exports', 'settings', 'onboarding', 'reports', 'sync'];
  const kinds = [
    (a) => [`${a}: page loads slowly with many rows`, `Loading the ${a} page takes more than ten seconds when the account has many records.`],
    (a) => [`${a}: typo in empty state`, `The empty state of ${a} has a typo in its second sentence.`],
    (a) => [`${a}: add keyboard shortcut`, `It would help to open ${a} with a keyboard shortcut.`],
    (a) => [`${a}: tooltip cut off on small screens`, `On a 360px wide screen the tooltip in ${a} is cut at the right edge.`],
    (a) => [`${a}: dark mode contrast`, `Secondary text in ${a} is hard to read in dark mode.`],
    (a) => [`${a}: flaky end-to-end test`, `The ${a} end-to-end test fails about once in twenty runs on CI.`],
  ];
  const out = [];
  for (let i = 1; i <= n; i++) {
    const a = g.pick(areas);
    const [title, body] = g.pick(kinds)(a);
    out.push({ number: i, title, body, state: g.r() < 0.8 ? 'open' : 'closed', labels: [a, g.pick(['bug', 'enhancement', 'chore'])], created: iso(Date.parse('2026-01-05T09:00:00Z') + i * 86400000 * 0.9) });
  }
  for (const [k, v] of Object.entries(plant)) Object.assign(out[Number(k) - 1], { body: v.title, labels: ['bug'] }, v);
  return JSON.stringify(out, null, 2) + '\n';
}

// A long specification in numbered sections; `facts` are the sentences tasks ask about.
export function spec({ seed, sections = 120, facts = {} }) {
  const g = rng(seed);
  const topics = ['accounts', 'workspaces', 'roles', 'audit trail', 'exports', 'imports', 'webhooks', 'rate limits', 'sessions', 'billing', 'invoices', 'search', 'notifications', 'retention', 'backups'];
  const verbs = ['must', 'should', 'may'];
  const out = ['# Platform specification', ''];
  for (let s = 1; s <= sections; s++) {
    const t = topics[(s - 1) % topics.length];
    out.push(`## ${s}. ${t[0].toUpperCase()}${t.slice(1)} (part ${Math.ceil(s / topics.length)})`, '');
    for (let p = 0; p < 6; p++) {
      out.push(`${s}.${p + 1} The service ${g.pick(verbs)} ${g.pick(['record', 'validate', 'reject', 'queue', 'log', 'cache'])} each ${t} ${g.pick(['request', 'change', 'event', 'read'])} within ${g.int(1, 60)} ${g.pick(['seconds', 'minutes'])} and ${g.pick(['report', 'expose', 'keep'])} its status for ${g.int(2, 400)} hours unless an administrator ${g.pick(['overrides', 'extends', 'shortens'])} it.`);
    }
    if (facts[s]) out.push(...facts[s]);
    out.push('');
  }
  return out.join('\n');
}

// Many short notes, one of which answers the question.
export function snippets({ seed, n = 40, answer }) {
  const g = rng(seed);
  const subjects = ['retry policy', 'cache warmup', 'log levels', 'feature flags', 'database migrations', 'API pagination', 'error budgets', 'secrets loading', 'deploy freeze', 'cron jobs', 'health checks', 'tracing headers'];
  const files = {};
  for (let i = 1; i <= n; i++) {
    const s = subjects[(i - 1) % subjects.length];
    files[`notes/note-${String(i).padStart(2, '0')}.md`] = `# ${s[0].toUpperCase()}${s.slice(1)}\n\nThis note covers ${s}. Ownership sits with team ${g.pick(['blue', 'green', 'orange'])}. ${g.pick(['Ask in the platform channel before changing it.', 'Defaults are fine for most services.', 'See the runbook for edge cases.'])} The signing service is mentioned here only as a consumer of ${s}.\n`;
  }
  Object.assign(files, answer);
  return files;
}

export function tickets({ seed, n = 40, plant = {}, pad = 2 }) {
  const g = rng(seed);
  const asks = ['How do I add a second admin?', 'The export button is greyed out, why?', 'Can I change the invoice address?', 'Where do I find the API key?', 'Is there a mobile app?', 'The dashboard shows yesterday\'s numbers.', 'Please add a Spanish translation.', 'Can I export invoices as PDF?'];
  const rows = [];
  for (let i = 1; i <= n; i++) rows.push({ id: `T-${String(i).padStart(pad, '0')}`, from: `customer-${g.int(100, 999)}`, text: plant[i] ?? g.pick(asks) });
  return rows.map((r) => JSON.stringify(r)).join('\n') + '\n';
}

// A large service catalog in YAML; `plant` sets one service's deployments.
export function servicesYaml({ seed, n = 400, plant }) {
  const g = rng(seed);
  const words = ['ledger', 'orders', 'billing', 'search', 'profile', 'notify', 'media', 'audit', 'quota', 'report', 'export', 'import', 'auth', 'session', 'catalog', 'pricing'];
  const regions = ['eu-west', 'eu-central', 'us-east', 'ap-south'];
  const out = ['services:'];
  for (let i = 0; i < n; i++) {
    const name = i === Math.floor(n / 2) ? plant.name : `${g.pick(words)}-${g.pick(words)}-${i}`;
    out.push(`  - name: ${name}`, `    owner: team-${g.pick(['blue', 'green', 'orange', 'violet'])}`, '    deployments:');
    for (const r of regions) {
      const t = name === plant.name && plant[r] ? plant[r] : g.int(5, 120) * 100;
      out.push(`      - region: ${r}`, `        replicas: ${g.int(1, 12)}`, `        request_timeout_ms: ${t}`, `        max_body_kb: ${g.int(64, 4096)}`);
    }
  }
  return out.join('\n') + '\n';
}

export function handbook({ seed, chapters = 60, plant }) {
  const g = rng(seed);
  const out = ['# Engineering handbook', ''];
  for (let c = 1; c <= chapters; c++) {
    out.push(`## Chapter ${c}`, '');
    for (let p = 0; p < 8; p++) out.push(`Teams ${g.pick(['review', 'document', 'rotate', 'measure'])} their ${g.pick(['runbooks', 'dashboards', 'alerts', 'dependencies'])} every ${g.int(2, 12)} weeks; a sev${g.int(1, 4)} drill runs ${g.pick(['quarterly', 'monthly'])} and pages the ${g.pick(['primary', 'secondary'])} after ${g.int(5, 90)} minutes of silence during drills only.`);
    if (plant[c]) out.push('', ...plant[c]);
    out.push('');
  }
  return out.join('\n');
}

export function eventsCsv({ seed, rows = 50000, plant }) {
  const g = rng(seed);
  const events = ['login', 'logout', 'plan_upgrade', 'invoice_paid', 'export_started', 'seat_added', 'seat_removed'];
  const t0 = Date.parse('2026-03-10T00:00:00Z');
  const out = ['ts,user_id,event,plan'];
  for (let i = 0; i < rows; i++) {
    const ts = iso(t0 + i * 60000 + g.int(0, 59999));
    out.push(`${ts},u-${g.int(10000, 99999)},${g.pick(events)},${g.pick(['free', 'team', 'business'])}`);
  }
  for (const [i, line] of plant) out.splice(i, 0, line);
  return out.join('\n') + '\n';
}

export function catalogJson({ seed, n = 3000, plant }) {
  const g = rng(seed);
  const items = [];
  for (let i = 0; i < n; i++) {
    const sku = `${g.pick(['LMP', 'CHR', 'TBL', 'SHF', 'RUG'])}-${g.int(1000, 9999)}`;
    if (sku === plant.sku) continue;
    items.push({ sku, name: `${g.pick(['Oak', 'Ash', 'Steel', 'Linen'])} ${g.pick(['lamp', 'chair', 'table', 'shelf', 'rug'])}`, prices: { retail: g.int(1500, 90000) / 100, outlet: g.int(900, 60000) / 100, trade: g.int(800, 50000) / 100 } });
  }
  items.splice(Math.floor(n * 0.7), 0, plant.item);
  return JSON.stringify({ currency: 'EUR', items }, null, 1) + '\n';
}

const page = (body, css = '') => `<!doctype html><html><head><meta charset="utf-8"><style>
body{font-family:Helvetica,Arial,sans-serif;margin:0;color:#1d1d1f;background:#fff}
${css}</style></head><body>${body}</body></html>`;

const landingCss = `
nav{display:flex;align-items:center;gap:28px;padding:22px 64px;border-bottom:1px solid #e5e5e5;font-size:16px}
nav .logo{font-weight:700;font-size:20px;margin-right:auto}
.hero{padding:80px 64px 40px}
h1{font-size:52px;margin:0 0 16px;letter-spacing:-1px}
.hero p{font-size:20px;color:#555;max-width:640px}
.cta{display:flex;gap:16px;margin-top:28px}
.btn{padding:14px 26px;border-radius:8px;font-size:16px;font-weight:600}
.primary{background:#1f7a4d;color:#fff}.secondary{border:1px solid #1d1d1f}
.cards{display:flex;gap:24px;padding:24px 64px}
.card{flex:1;border:1px solid #e5e5e5;border-radius:12px;padding:24px}
.card h3{margin:0 0 8px}`;

export function landing({ nav = ['Product', 'Pricing', 'Customers', 'Docs'], heading = 'Plan your week in minutes', sub = 'One calendar for the whole team, with the boring parts done for you.', buttons = ['Start free', 'Book a demo'], cards = ['Shared calendars', 'Smart reminders', 'Audit log'], primary = '#1f7a4d' } = {}) {
  const css = landingCss.replace('#1f7a4d', primary);
  return page(`<nav><span class="logo">Weekly</span>${nav.map((n) => `<span>${n}</span>`).join('')}</nav>
<section class="hero"><h1>${heading}</h1><p>${sub}</p><div class="cta">${buttons.map((b, i) => `<span class="btn ${i ? 'secondary' : 'primary'}">${b}</span>`).join('')}</div></section>
<section class="cards">${cards.map((c) => `<div class="card"><h3>${c}</h3><p>Everything you need for ${c.toLowerCase()}.</p></div>`).join('')}</section>`, css);
}

const docCss = `body{padding:48px;font-size:14px}h1{font-size:28px}table{border-collapse:collapse;width:100%;margin:18px 0}
td,th{border:1px solid #ccc;padding:6px 8px;text-align:left}.meta td{border:none;padding:2px 12px 2px 0}.page{page-break-after:always}`;

export function invoiceHtml() {
  const lines = [['Consulting, February', 18, 180], ['Design review', 6, 165], ['Hosting, Q1', 1, 88.6]];
  const sub = lines.reduce((s, [, q, p]) => s + q * p, 0);
  return page(`<h1>Invoice</h1><table class="meta"><tr><td>Invoice number</td><td>INV-2026-0417</td></tr>
<tr><td>Issue date</td><td>31 March 2026</td></tr><tr><td>Due date</td><td>30 April 2026</td></tr><tr><td>Bill to</td><td>Example Trading Ltd, 4 Harbour Road, Bristol</td></tr></table>
<table><tr><th>Item</th><th>Qty</th><th>Unit (EUR)</th><th>Amount (EUR)</th></tr>
${lines.map(([d, q, p]) => `<tr><td>${d}</td><td>${q}</td><td>${p.toFixed(2)}</td><td>${(q * p).toFixed(2)}</td></tr>`).join('')}
<tr><td colspan="3">Subtotal</td><td>${sub.toFixed(2)}</td></tr><tr><td colspan="3">VAT 0% (reverse charge)</td><td>0.00</td></tr>
<tr><th colspan="3">Total due</th><th>EUR ${sub.toLocaleString('en-US', { minimumFractionDigits: 2 })}</th></tr></table>`, docCss);
}

export function purchaseOrderHtml() {
  const g = rng(41);
  const rows = [];
  for (let i = 0; i < 90; i++) rows.push([`X-${g.int(1000, 9999)}`, `${g.pick(['Bolt', 'Hinge', 'Bracket', 'Panel', 'Cable'])} ${g.pick(['M4', 'M6', 'steel', 'oak', '2m'])}`, g.int(1, 400)]);
  rows[63] = ['X-7741', 'Bracket steel, wide', 260];
  const pages = [rows.slice(0, 30), rows.slice(30, 60), rows.slice(60)];
  return page(pages.map((rs, i) => `<div class="page"><h1>Purchase order PO-88213${i ? ' (continued)' : ''}</h1>
${i ? '' : '<table class="meta"><tr><td>Buyer</td><td>Example Workshop GmbH</td></tr><tr><td>Ship to</td><td>Werkstrasse 12, 4051 Basel</td></tr><tr><td>Bill to</td><td>Postfach 88, 8001 Zurich</td></tr></table>'}
<table><tr><th>SKU</th><th>Description</th><th>Qty</th></tr>${rs.map(([s, d, q]) => `<tr><td>${s}</td><td>${d}</td><td>${q}</td></tr>`).join('')}</table></div>`).join(''), docCss);
}

export function dashboardHtml() {
  const card = (k, v, d) => `<div class="kpi"><div class="k">${k}</div><div class="v">${v}</div><div class="d">${d}</div></div>`;
  return page(`<header>Overview · March 2026</header><div class="row">${card('Active users', '12,804', '+4.1% vs Feb')}${card('Churn', '3.2%', '-0.4 pt vs Feb')}${card('MRR', '€48,120', '+€2,310 vs Feb')}${card('Open tickets', '37', '+5 vs Feb')}</div>
<div class="chart">${Array.from({ length: 24 }, (_, i) => `<span style="height:${40 + ((i * 37) % 120)}px"></span>`).join('')}</div>`,
  `header{padding:20px 32px;font-size:22px;font-weight:700;border-bottom:1px solid #eee}.row{display:flex;gap:20px;padding:28px 32px}
.kpi{flex:1;border:1px solid #e5e5e5;border-radius:10px;padding:18px}.k{color:#666;font-size:14px}.v{font-size:34px;font-weight:700;margin:6px 0}.d{font-size:13px;color:#1f7a4d}
.chart{display:flex;align-items:flex-end;gap:8px;height:180px;padding:0 32px}.chart span{flex:1;background:#c9d8f0;border-radius:3px 3px 0 0}`);
}

export function settingsHtml() {
  const field = (l, v) => `<div class="f"><label>${l}</label><div class="in">${v}</div></div>`;
  return page(`<h2>Workspace settings</h2>${field('Workspace name', 'North studio')}${field('Retention period', '18 months')}
<div class="f"><label>Region</label><div class="radios"><span>○ United States</span><span>● European Union</span><span>○ Asia Pacific</span></div></div>
${field('Default role for new members', 'Viewer')}<div class="f"><label>Two-factor authentication</label><div class="in">Required for admins</div></div>`,
  `body{padding:32px 48px}h2{font-size:26px}.f{margin:18px 0;max-width:560px}label{display:block;font-size:14px;color:#555;margin-bottom:6px}
.in{border:1px solid #ccc;border-radius:6px;padding:10px 12px;font-size:16px}.radios{display:flex;gap:24px;font-size:16px}`);
}

// Rendered once with headless Chrome and committed, so every run reads the same bytes.
export const RENDERED = {
  'invoice.pdf': { html: invoiceHtml, pdf: true },
  'purchase-order.pdf': { html: purchaseOrderHtml, pdf: true },
  'dashboard.png': { html: dashboardHtml },
  'settings.png': { html: settingsHtml, size: '1000,640' },
  'landing-ref.png': { html: () => landing() },
  'landing-nav.png': { html: () => landing({ nav: ['Product', 'Customers', 'Docs'] }) },
  'landing-heading.png': { html: () => landing({ heading: 'Plan your week in seconds' }) },
  'landing-demo.png': { html: () => landing({ buttons: ['Start free'] }) },
  'landing-cards.png': { html: () => landing({ cards: ['Shared calendars', 'Smart reminders'], primary: '#2557d6' }) },
};

// Hard tier: text sized past Read's 2,000-line window but inside find_in's 16,320 lines and 4 MiB.
export const flagNoise = [
  (g) => `INFO  [flags] ${g.pick(['search.fuzzy_match', 'checkout.new_button', 'emails.weekly_digest', 'profile.avatar_crop'])} rollout ${g.pick([10, 25, 50, 100])}% (was ${g.pick([0, 5, 10])}%)`,
  (g) => `ERROR [payments] capture retry ${g.int(1, 3)}/3 for order ${g.int(100000, 999999)}: card declined (customer)`,
  (g) => `WARN  [payments] 3ds challenge timed out for order ${g.int(100000, 999999)}`,
];

export function chats({ seed, n = 2400, plant = {} }) {
  const g = rng(seed);
  const topics = [
    ['Hi, my parcel is late, it said Tuesday.', 'Sorry about that, the carrier shows it out for delivery today.'],
    ['I logged in from my new phone, is that why you emailed me?', 'Yes, we send a notice for every new device. Nothing else to do.'],
    ['Can I change the delivery address on my open order?', 'Done, the new address is saved on the order.'],
    ['I moved, so I updated my saved address. Will old orders change?', 'No, only new orders use the new address.'],
    ['The app logged me out on my laptop.', 'Sessions end after 30 days. Please sign in again.'],
    ['Do you ship to Norway?', 'We do, delivery takes 4 to 6 working days.'],
    ['I signed in from a hotel in Madrid while travelling, all fine, just checking.', 'Thanks for letting us know, that sign-in looks normal.'],
    ['How do I get an invoice for my order?', 'You can download it under Orders, then Invoice.'],
    ['My discount code does not apply.', 'That code expired last week, here is a new one.'],
  ];
  const rows = [];
  for (let i = 1; i <= n; i++) {
    const chat = `C-${String(i).padStart(5, '0')}`;
    const [a, b] = plant[i] ?? g.pick(topics);
    rows.push({ chat, from: 'customer', text: a }, { chat, from: 'agent', text: b });
    for (let k = g.int(0, 3); k > 0; k--) rows.push({ chat, from: g.pick(['customer', 'agent']), text: g.pick(['Thanks!', 'Anything else I can help with?', 'Great, that works.', 'Have a nice day.', 'One moment please.']) });
  }
  return rows.map((r) => JSON.stringify(r)).join('\n') + '\n';
}

export function productLines({ seed, n = 6000, plant }) {
  const g = rng(seed);
  const names = ['stacking cups', 'wooden puzzle', 'plush rabbit', 'bath boat', 'shape sorter', 'kite', 'marble run', 'chess set', 'paint kit', 'train set'];
  const blurbs = [
    'Soft edges, made for little hands.', 'Suitable from 12 months.', 'Non-toxic, child-safe paint.', 'Loved by toddlers and parents alike.',
    'Toddler-friendly rounded corners.', 'Machine washable at 30 degrees.', 'Comes in a recycled cardboard box.', 'Batteries not included.',
    'Assembly takes about ten minutes.', 'Made from FSC-certified beech.',
  ];
  const rows = [];
  for (let i = 0; i < n; i++) rows.push({ sku: `TOY-${String(10000 + i * 7 + g.int(0, 6)).padStart(5, '0')}`, name: `${g.pick(['Oak', 'Maple', 'Cotton', 'Bright'])} ${g.pick(names)}`, price: g.int(600, 9000) / 100, description: `${g.pick(blurbs)} ${g.pick(blurbs)}` });
  rows.splice(Math.floor(n * 0.77), 0, plant);
  return rows.map((r) => JSON.stringify(r)).join('\n') + '\n';
}

export function notes({ seed, n = 250, plant = {} }) {
  const g = rng(seed);
  const subjects = ['retry policy', 'cache warmup', 'log levels', 'feature flags', 'database migrations', 'API pagination', 'error budgets', 'secrets loading', 'deploy freeze', 'cron jobs', 'health checks', 'tracing headers', 'webhook retries', 'TLS certificates', 'partner API keys', 'on-call handover'];
  const periodic = (s) => g.pick([`The ${s} review happens every ${g.int(2, 12)} weeks.`, `Someone checks ${s} dashboards every ${g.int(1, 30)} days.`, `${s[0].toUpperCase()}${s.slice(1)} settings were last changed ${g.int(2, 40)} days ago.`]);
  const files = {};
  for (let i = 1; i <= n; i++) {
    const s = subjects[(i - 1) % subjects.length];
    files[`notes/note-${String(i).padStart(3, '0')}.md`] = `# ${s[0].toUpperCase()}${s.slice(1)}\n\nOwned by team ${g.pick(['blue', 'green', 'orange', 'violet'])}. ${periodic(s)} ${g.pick(['Ask in the platform channel before changing it.', 'Defaults are fine for most services.', 'See the runbook for edge cases.'])}\n`;
  }
  Object.assign(files, plant);
  return files;
}

export function minutes({ seed, meetings = 160, plant = {} }) {
  const g = rng(seed);
  const said = ['the backlog grew by', 'support volume fell by', 'the release slipped by', 'the hiring plan adds', 'churn moved by'];
  const wrap = (text) => text.match(/.{1,70}(\s|$)/g).map((l) => l.trimEnd());
  const out = ['# Leadership meeting minutes', ''];
  const t0 = Date.parse('2026-01-05T00:00:00Z');
  for (let m = 0; m < meetings; m++) {
    const date = iso(t0 + m * 86400000 * 2).slice(0, 10);
    out.push(`## Meeting ${date}`, '');
    for (let p = 0; p < 7; p++) {
      const para = Array.from({ length: g.int(3, 6) }, () => `${g.pick(['Anna', 'Marco', 'Lea', 'Tom', 'Sara'])} said ${g.pick(said)} ${g.int(2, 40)} ${g.pick(['items', 'percent', 'days', 'people'])} since the last meeting.`).join(' ');
      out.push(...wrap(para), '');
    }
    if (plant[date]) out.push(...plant[date], '');
  }
  return out.join('\n');
}

const shotCss = `body{padding:36px 48px;width:804px}h2{font-size:24px;margin:0 0 6px}.sub{color:#666;font-size:14px;margin-bottom:22px}
table{border-collapse:collapse;width:100%;font-size:16px}td{padding:9px 4px;border-bottom:1px solid #eee}td:last-child{text-align:right}
.tot td{font-weight:700;font-size:18px;border-bottom:none}.btn{margin-top:22px;background:#1f7a4d;color:#fff;padding:12px 20px;border-radius:8px;display:inline-block;font-weight:600}`;

export function checkoutHtml(i, shipping = '4.90') {
  const g = rng(500 + i);
  const items = Array.from({ length: g.int(1, 3) }, () => [g.pick(['Linen shirt', 'Wool socks', 'Canvas tote', 'Leather belt', 'Rain jacket']), g.int(1200, 8900) / 100]);
  const sub = items.reduce((s, [, p]) => s + p, 0);
  return page(`<h2>Checkout</h2><div class="sub">Order ${g.int(40000, 49999)} · ${g.pick(['Anna K.', 'Luca M.', 'Jonas P.', 'Mia R.'])}</div><table>
${items.map(([n, p]) => `<tr><td>${n}</td><td>€${p.toFixed(2)}</td></tr>`).join('')}
<tr><td>Shipping</td><td>€${shipping}</td></tr><tr class="tot"><td>Total</td><td>€${(sub + Number(shipping)).toFixed(2)}</td></tr></table><span class="btn">Pay now</span>`, shotCss);
}

export const REGIONS = [['Dublin', 182000, 1270], ['Frankfurt', 410000, 4900], ['Madrid', 96000, 710], ['Milan', 121000, 1080], ['Oslo', 52000, 1840], ['Paris', 265000, 3020],
  ['Prague', 64000, 560], ['Stockholm', 88000, 930], ['Vienna', 73000, 640], ['Warsaw', 99000, 1150], ['Zurich', 57000, 690], ['Lisbon', 61000, 820]];

export function regionHtml(i) {
  const [name, req, err] = REGIONS[i - 1];
  const card = (k, v) => `<div class="kpi"><div class="k">${k}</div><div class="v">${v}</div></div>`;
  return page(`<header>Edge traffic · ${name} · last 24 h</header><div class="row">${card('Requests', req.toLocaleString('en-US'))}${card('Errors', err.toLocaleString('en-US'))}${card('p95 latency', `${180 + i * 7} ms`)}</div>`,
  `header{padding:20px 32px;font-size:22px;font-weight:700;border-bottom:1px solid #eee}.row{display:flex;gap:20px;padding:28px 32px}
.kpi{flex:1;border:1px solid #e5e5e5;border-radius:10px;padding:18px}.k{color:#666;font-size:14px}.v{font-size:32px;font-weight:700;margin:6px 0}`);
}

export const CASH = [4, 9, 13];

export function receiptHtml(i) {
  const g = rng(700 + i);
  const items = Array.from({ length: g.int(2, 5) }, () => [g.pick(['Milk 1L', 'Bread', 'Apples 1kg', 'Coffee beans', 'Pasta', 'Olive oil', 'Eggs x6']), g.int(90, 1290) / 100]);
  const tot = items.reduce((s, [, p]) => s + p, 0);
  const pay = CASH.includes(i) ? ['Cash', `€${(Math.ceil(tot / 5) * 5).toFixed(2)}`] : [`Card ****${g.int(1000, 9999)}`, `€${tot.toFixed(2)}`];
  const extra = i === 11 ? '<tr><td>Cashback</td><td>€20.00</td></tr>' : '';
  return page(`<h2>Corner Market</h2><div class="sub">Receipt ${g.int(100000, 999999)} · 2026-05-${String(i + 3).padStart(2, '0')} · Cashier: ${g.pick(['Ines', 'Paul', 'Rosa'])}</div><table>
${items.map(([n, p]) => `<tr><td>${n}</td><td>€${p.toFixed(2)}</td></tr>`).join('')}<tr class="tot"><td>Total</td><td>€${tot.toFixed(2)}</td></tr>
<tr><td>Paid with ${pay[0]}</td><td>${pay[1]}</td></tr>${extra}</table>`, shotCss.replace('width:804px', 'width:420px'));
}

export function contractHtml() {
  const g = rng(61);
  const heads = ['Definitions', 'Services', 'Fees', 'Invoicing', 'Service levels', 'Support', 'Customer data', 'Security', 'Data protection', 'Confidentiality', 'Intellectual property', 'Warranties', 'Liability', 'Term and termination', 'Exit', 'Insurance', 'Audit', 'Subcontracting', 'Notices', 'General'];
  const plant = {
    '9.2': "The Supplier shall notify the Customer of any Personal Data Breach without undue delay and in any case within twenty-four (24) hours of becoming aware of it.",
    '9.6': 'The Supplier shall report security incidents that do not involve Personal Data within seventy-two (72) hours.',
    '14.1': "The Supplier may terminate this Agreement for convenience on one hundred and eighty (180) days' written notice.",
    '14.3': "The Customer may terminate this Agreement for convenience on ninety (90) days' written notice to the Supplier.",
    '14.4': 'Either party may terminate this Agreement with immediate effect if the other party commits a material breach that is not remedied within thirty (30) days.',
  };
  const out = ['<h1>Master Services Agreement</h1><p>Between Example Buyer AG (the "Customer") and Example Cloud Ltd (the "Supplier").</p>'];
  heads.forEach((h, s) => {
    out.push(`<h2>${s + 1}. ${h}</h2>`);
    for (let c = 1; c <= 24; c++) {
      const id = `${s + 1}.${c}`;
      out.push(`<p><b>${id}</b> ${plant[id] ?? `The ${g.pick(['Supplier', 'Customer'])} ${g.pick(['shall', 'may', 'will'])} ${g.pick(['provide', 'review', 'maintain', 'document', 'agree'])} the ${h.toLowerCase()} ${g.pick(['schedule', 'records', 'procedures', 'reports'])} ${g.pick(['each quarter', 'on request', 'within thirty (30) days', 'at least once a year'])}, subject to clause ${g.int(1, 20)}.${g.int(1, 14)} and the ${g.pick(['Order Form', 'Service Description', 'Data Processing Addendum'])}. ${g.pick(['Any change requires written agreement.', 'Reasonable costs are borne by the requesting party.', 'This does not limit any other right under this Agreement.'])}`}</p>`);
    }
  });
  return page(out.join('\n'), `body{padding:56px 64px;font-size:13px;line-height:1.55}h1{font-size:24px}h2{font-size:16px;margin-top:26px}p{margin:8px 0}`);
}

const pad2 = (i) => String(i).padStart(2, '0');
Object.assign(RENDERED,
  Object.fromEntries(Array.from({ length: 12 }, (_, k) => [`hard/checkout-${pad2(k + 1)}.png`, { html: () => checkoutHtml(k + 1, k + 1 === 8 ? '4.50' : '4.90'), size: '900,600' }])),
  Object.fromEntries(Array.from({ length: 12 }, (_, k) => [`hard/region-${pad2(k + 1)}.png`, { html: () => regionHtml(k + 1), size: '900,300' }])),
  Object.fromEntries(Array.from({ length: 15 }, (_, k) => [`hard/receipt-${pad2(k + 1)}.png`, { html: () => receiptHtml(k + 1), size: '520,520' }])),
  { 'hard/contract.pdf': { html: contractHtml, pdf: true } });
