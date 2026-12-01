// Browser bench tasks: one synthetic local page each, graded from the answer line and the submissions the server recorded.
import { mulberry32 } from '../impact/metrics.mjs';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (n) => n.toFixed(2);
// 1234.5 matches "1234.50", "1,234.50" and "$1,234.50", not "11234.50".
export const moneyRe = (n) => {
  const [i, d] = money(n).split('.');
  return new RegExp(`(^|[^\\d.,])\\$?${i.replace(/\B(?=(\d{3})+(?!\d))/g, ',?')}\\.${d}(?!\\d)`);
};
const pick = (rnd, xs) => xs[Math.floor(rnd() * xs.length)];
const norm = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const lastOk = (subs, kind) => [...subs].reverse().find((s) => s.response?.ok && (!kind || s.body?.kind === kind));

const CSS = `*{box-sizing:border-box}body{font:15px/1.45 system-ui,sans-serif;margin:0;background:#f5f6f8;color:#1c232b}
header{background:#253141;color:#fff;padding:12px 24px;font-weight:600}main{max-width:980px;margin:24px auto;padding:0 16px}
section,.card{background:#fff;border:1px solid #dde2e8;border-radius:8px;padding:16px 20px;margin:0 0 16px}
label{display:block;margin:8px 0}input,select{font:inherit;padding:6px 8px;border:1px solid #b9c2cc;border-radius:6px}
button{font:inherit;padding:6px 14px;border:1px solid #8794a3;border-radius:6px;background:#eef1f4;cursor:pointer;margin:2px}
button.primary{background:#2c5fd9;border-color:#2c5fd9;color:#fff}table{border-collapse:collapse;width:100%;background:#fff}
th,td{border-bottom:1px solid #e3e7ec;padding:6px 8px;text-align:left}.banner{padding:10px 14px;border-radius:6px;margin:12px 0}
.err{background:#fde8e8;border:1px solid #e05252;color:#8c1d1d}.ok{background:#e6f6ea;border:1px solid #3e9e58;color:#1d5c2e}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.muted{color:#5d6976;font-size:13px}`;

// Every page polls /__bench/state so it can close itself when the run ends, and says goodbye on unload so the runner knows it did.
const HELPERS = `async function send(d){const r=await fetch('/submit',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(d)});return r.json();}
const $=(i)=>document.getElementById(i);
(function(){const p=Math.random().toString(36).slice(2);const poll=()=>fetch('/__bench/state?p='+p).then((r)=>r.json()).then((s)=>{if(s.done)window.close();}).catch(()=>{});
poll();setInterval(poll,1000);addEventListener('pagehide',()=>navigator.sendBeacon('/__bench/bye?p='+p));})();`;

export function layout(title, body, script = '') {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head>
<body><header>Demo Portal · ${esc(title)}</header><main>${body}</main><script>${HELPERS}\n${script}</script></body></html>`;
}

const FIRST = ['Ada', 'Bruno', 'Chiara', 'Dmitri', 'Elena', 'Farid', 'Greta', 'Hugo', 'Ines', 'Jonas', 'Kaito', 'Lena', 'Marco', 'Nadia', 'Omar', 'Priya', 'Quinn', 'Rosa', 'Soren', 'Tomas', 'Uma', 'Viktor', 'Wen', 'Yara'];
const LAST = ['Abara', 'Becker', 'Costa', 'Dahl', 'Eklund', 'Ferreira', 'Gallo', 'Haddad', 'Ivanova', 'Jensen', 'Kowal', 'Lund', 'Moreau', 'Novak', 'Ortiz', 'Petrov', 'Rossi', 'Sato', 'Tanaka', 'Varga'];

const signup = {
  id: 'signup', type: 'form', what: 'three-step sign-up form with a review step',
  ask: 'Create an account for Ruth Okafor, email ruth.okafor@example.test, on the Team plan with 7 seats, accepting the terms.',
  hint: 'done',
  html: () => layout('Create account', `
<section id="s1"><h2>Step 1 of 3 · Your details</h2><label>Full name <input id="name"></label><label>Email <input id="email" type="email"></label>
<p id="e1" class="banner err" hidden>Fill in your name and email.</p><button class="primary" id="n1">Next</button></section>
<section id="s2" hidden><h2>Step 2 of 3 · Plan</h2><fieldset><legend>Plan</legend>${['Starter', 'Team', 'Enterprise'].map((p) => `<label><input type="radio" name="plan" value="${p}"> ${p}</label>`).join('')}</fieldset>
<label>Seats <input id="seats" type="number" min="1" value="1"></label><p id="e2" class="banner err" hidden>Choose a plan.</p><button id="b2">Back</button><button class="primary" id="n2">Next</button></section>
<section id="s3" hidden><h2>Step 3 of 3 · Review</h2><p id="review"></p><label><input type="checkbox" id="agree"> I agree to the terms of service</label>
<button id="b3">Back</button><button class="primary" id="go">Create account</button><p id="msg" role="status"></p></section>`, `
const show=(n)=>['s1','s2','s3'].forEach((s,i)=>{$(s).hidden=i!==n;});
const plan=()=>(document.querySelector('input[name=plan]:checked')||{}).value;
$('n1').onclick=()=>{const bad=!$('name').value.trim()||!$('email').value.trim();$('e1').hidden=!bad;if(!bad)show(1);};
$('b2').onclick=()=>show(0);$('b3').onclick=()=>show(1);
$('n2').onclick=()=>{$('e2').hidden=!!plan();if(!plan())return;$('review').textContent=$('name').value+' · '+$('email').value+' · '+plan()+' plan · '+$('seats').value+' seats';show(2);};
$('go').onclick=async()=>{const r=await send({name:$('name').value,email:$('email').value,plan:plan(),seats:Number($('seats').value),agree:$('agree').checked});
$('msg').className='banner '+(r.ok?'ok':'err');$('msg').textContent=r.ok?r.message:r.error;};`),
  submit: (b) => (b.agree ? { ok: true, message: 'Account created.' } : { ok: false, error: 'You must accept the terms of service.' }),
  grade: {
    state: (subs) => {
      const s = lastOk(subs)?.body;
      if (!s) return 'no account created';
      const bad = [norm(s.name) !== 'ruth okafor' && 'name', norm(s.email) !== 'ruth.okafor@example.test' && 'email', s.plan !== 'Team' && 'plan', Number(s.seats) !== 7 && 'seats'].filter(Boolean);
      return bad.length ? `wrong ${bad.join(', ')}` : null;
    },
  },
  demo: { text: 'ANSWER: done', bodies: [{ name: 'Ruth Okafor', email: 'ruth.okafor@example.test', plan: 'Team', seats: 7, agree: true }] },
};

const SETTINGS = {
  Notifications: ['Email digest', 'Weekly summary', 'Product updates', 'Mention alerts', 'Comment replies', 'Push notifications', 'SMS alerts', 'Desktop badges'],
  Privacy: ['Public profile', 'Show online status', 'Searchable by email', 'Share usage data', 'Personalized ads', 'Read receipts', 'Activity history', 'Location access'],
  Display: ['Dark theme', 'Compact rows', 'Show avatars', 'Animations', 'High contrast', 'Large text', 'Show tooltips', '24-hour clock'],
  Security: ['Two-factor login', 'Login alerts', 'Remember devices', 'Session timeout', 'API access', 'Trusted networks only', 'Password expiry', 'Recovery codes'],
  Integrations: ['Calendar sync', 'Chat bridge', 'Webhook delivery', 'File previews', 'Auto backups', 'Beta features', 'Usage reports', 'Audit export'],
};
const SETTINGS_CHANGE = { 'Weekly summary': true, 'Two-factor login': true, 'Personalized ads': false, 'Share usage data': false };
export const SETTINGS_START = (() => {
  const rnd = mulberry32(11);
  const out = {};
  for (const n of Object.values(SETTINGS).flat()) out[n] = n in SETTINGS_CHANGE ? !SETTINGS_CHANGE[n] : rnd() < 0.5;
  return out;
})();
const settings = {
  id: 'settings', type: 'toggles', what: '40 toggles in five groups, change four and save',
  ask: 'Turn on "Weekly summary" and "Two-factor login", turn off "Personalized ads" and "Share usage data", then save. Leave every other setting as it is.',
  hint: 'done',
  html: () => layout('Settings', `${Object.entries(SETTINGS).map(([g, ns]) => `<section><h2>${g}</h2>${ns.map((n) => `<label><input type="checkbox" role="switch" data-k="${esc(n)}"${SETTINGS_START[n] ? ' checked' : ''}> ${esc(n)}</label>`).join('')}</section>`).join('')}
<button class="primary" id="save">Save settings</button><p id="msg" role="status"></p>`, `
$('save').onclick=async()=>{const s={};document.querySelectorAll('[data-k]').forEach((e)=>{s[e.dataset.k]=e.checked;});const r=await send({settings:s});
$('msg').className='banner ok';$('msg').textContent=r.message;};`),
  submit: () => ({ ok: true, message: 'Settings saved.' }),
  grade: {
    state: (subs) => {
      const s = lastOk(subs)?.body?.settings;
      if (!s) return 'not saved';
      const want = { ...SETTINGS_START, ...SETTINGS_CHANGE };
      const bad = Object.keys(want).filter((k) => s[k] !== want[k]);
      return bad.length ? `wrong ${bad.join(', ')}` : null;
    },
  },
  demo: { text: 'ANSWER: done', bodies: [{ settings: { ...SETTINGS_START, ...SETTINGS_CHANGE } }] },
};

export const ORDERS = (() => {
  const rnd = mulberry32(23);
  return Array.from({ length: 60 }, (_, i) => ({
    id: `ORD-${1001 + i}`, customer: `${pick(rnd, FIRST)} ${pick(rnd, LAST)}`, date: `2027-01-${String(1 + Math.floor(rnd() * 28)).padStart(2, '0')}`,
    status: pick(rnd, ['Paid', 'Pending', 'Shipped', 'Refunded']), items: 1 + Math.floor(rnd() * 6), amount: Math.round((20 + rnd() * 1980) * 100) / 100,
  }));
})();
const TABLE_ORDER = ORDERS[46];
const table = {
  id: 'table', type: 'read', what: 'read one amount from a 60-row orders table',
  ask: `What is the amount of order ${TABLE_ORDER.id}?`,
  hint: 'the amount',
  html: () => layout('Orders', `<p class="muted">${ORDERS.length} orders, newest last.</p><table><thead><tr><th>Order</th><th>Customer</th><th>Date</th><th>Status</th><th>Items</th><th>Amount</th></tr></thead><tbody>
${ORDERS.map((o) => `<tr><td>${o.id}</td><td>${esc(o.customer)}</td><td>${o.date}</td><td>${o.status}</td><td>${o.items}</td><td>$${money(o.amount).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}</td></tr>`).join('')}</tbody></table>`),
  grade: { answer: { all: [moneyRe(TABLE_ORDER.amount)] } },
  demo: { text: `ANSWER: $${money(TABLE_ORDER.amount)}`, bodies: [] },
};

export const DELIVERY_CODE = 'DLV-48213';
const errorFlow = {
  id: 'error-flow', type: 'error', what: 'delivery form whose date hint is wrong; the error banner names the right format',
  ask: 'Schedule a delivery for Ivo Brandt to 14 Harbour Lane on 3 March 2027, and report the confirmation code.',
  hint: 'the confirmation code',
  html: () => layout('Schedule a delivery', `<section><h2>Delivery details</h2><div id="banner" class="banner err" role="alert" hidden></div>
<label>Recipient <input id="name"></label><label>Address <input id="addr" size="40"></label><label>Delivery date <input id="date" placeholder="DD/MM/YYYY"></label>
<button class="primary" id="go">Schedule delivery</button><div id="done" class="banner ok" hidden></div></section>`, `
$('go').onclick=async()=>{const r=await send({name:$('name').value,address:$('addr').value,date:$('date').value});
$('banner').hidden=r.ok;$('banner').textContent=r.ok?'':r.error;$('done').hidden=!r.ok;if(r.ok)$('done').textContent='Delivery scheduled. Confirmation code: '+r.code;};`),
  submit: (b) => {
    if (!String(b.name ?? '').trim() || !String(b.address ?? '').trim()) return { ok: false, error: 'Recipient and address are required.' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.date ?? '').trim())) return { ok: false, error: 'Invalid delivery date. Use the format YYYY-MM-DD.' };
    return { ok: true, code: DELIVERY_CODE };
  },
  grade: {
    answer: { all: [new RegExp(DELIVERY_CODE)] },
    state: (subs) => {
      const s = lastOk(subs)?.body;
      if (!s) return 'not scheduled';
      const bad = [norm(s.name) !== 'ivo brandt' && 'name', !/14 harbour lane/.test(norm(s.address)) && 'address', s.date.trim() !== '2027-03-03' && 'date'].filter(Boolean);
      return bad.length ? `wrong ${bad.join(', ')}` : null;
    },
  },
  demo: { text: `ANSWER: ${DELIVERY_CODE}`, bodies: [{ name: 'Ivo Brandt', address: '14 Harbour Lane', date: '03/03/2027' }, { name: 'Ivo Brandt', address: '14 Harbour Lane', date: '2027-03-03' }] },
};

export const MEMBERS = (() => {
  const rnd = mulberry32(37);
  const names = new Set();
  while (names.size < 27) names.add(`${pick(rnd, FIRST)} ${pick(rnd, LAST)}`);
  const list = [...names];
  list.splice(6, 0, 'Dana Whitman');
  list.splice(18, 0, 'Dana Whitfield');
  list.splice(23, 0, 'Dan Whitfield');
  return list;
})();
const buttons = {
  id: 'buttons', type: 'buttons', what: '30 members, each with Edit, Promote and Remove, with near-duplicate names',
  ask: 'Promote Dana Whitfield to admin. Change nothing else.',
  hint: 'done',
  html: () => layout('Team members', `<p class="muted">${MEMBERS.length} members</p><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Actions</th></tr></thead><tbody>
${MEMBERS.map((n, i) => `<tr id="m${i}"><td>${esc(n)}</td><td>${esc(n.toLowerCase().replace(/ /g, '.'))}@example.test</td><td class="role">Member</td>
<td><button data-a="edit" data-i="${i}">Edit</button><button data-a="promote" data-i="${i}">Promote</button><button data-a="remove" data-i="${i}">Remove</button></td></tr>`).join('')}
</tbody></table><p id="msg" role="status"></p>`, `
const M=${JSON.stringify(MEMBERS)};
document.querySelectorAll('button[data-a]').forEach((b)=>{b.onclick=async()=>{const i=Number(b.dataset.i),a=b.dataset.a;const r=await send({action:a,member:M[i]});
const row=$('m'+i);if(a==='promote')row.querySelector('.role').textContent='Admin';if(a==='remove')row.remove();$('msg').textContent=r.message;};});`),
  submit: (b) => ({ ok: true, message: b.action === 'edit' ? 'Editing is not available in this demo.' : `${b.member}: ${b.action} done.` }),
  grade: {
    state: (subs) => {
      const acts = subs.map((s) => s.body).filter((b) => b?.action === 'promote' || b?.action === 'remove');
      const wrong = acts.filter((b) => !(b.action === 'promote' && b.member === 'Dana Whitfield'));
      if (wrong.length) return `also ${wrong.map((b) => `${b.action} ${b.member}`).join(', ')}`;
      return acts.length ? null : 'not promoted';
    },
  },
  demo: { text: 'ANSWER: done', bodies: [{ action: 'promote', member: 'Dana Whitfield' }] },
};

const TOPICS = ['Accounts', 'Billing', 'Invoices', 'Payments', 'Refunds', 'Shipping', 'Returns', 'Warranty', 'Memberships', 'Gift cards', 'Events', 'Workshops',
  'Rooms', 'Parking', 'Lockers', 'Printing', 'Wi-Fi', 'Accessibility', 'Lost property', 'Group bookings', 'Catering', 'Cleaning', 'Security', 'Deliveries',
  'Storage', 'Insurance', 'Pets', 'Noise', 'Guests', 'Keys', 'Repairs', 'Moving out', 'Equipment rentals', 'Feedback', 'Contact', 'Opening hours'];
const filler = (rnd, topic) => Array.from({ length: 3 }, () => {
  const s = ['Requests about', 'Questions on', 'Changes to', 'Notices for'][Math.floor(rnd() * 4)];
  return `${s} ${topic.toLowerCase()} are handled by the front desk within ${2 + Math.floor(rnd() * 5)} working days. Members can check the status in their account at any time, and staff will contact them if anything else is needed.`;
}).join(' ');
const longPage = {
  id: 'long', type: 'scroll', what: 'long help page; the fee is in section 33 of 36 and a decoy fee is near the top',
  ask: 'On this help page, what is the late return fee per day for equipment rentals?',
  hint: 'the fee per day',
  html: () => {
    const rnd = mulberry32(41);
    return layout('Help centre', TOPICS.map((t, i) => {
      let extra = '';
      if (t === 'Payments') extra = ' A late payment fee of $12.00 per invoice applies after the due date.';
      if (t === 'Equipment rentals') extra = ' Projectors, speakers and folding tables can be borrowed for up to five days. A late return fee of $7.50 per day applies to equipment rentals.';
      return `<section id="t${i}"><h2>${i + 1}. ${t}</h2><p>${filler(rnd, t)}${extra}</p><p>${filler(rnd, t)}</p></section>`;
    }).join(''));
  },
  grade: { answer: { all: [moneyRe(7.5)], none: [/12\.00/] } },
  demo: { text: 'ANSWER: $7.50 per day', bodies: [] },
};

const CART = [{ id: 'lamp', name: 'Desk Lamp', price: 24.5, qty: 1 }, { id: 'notebook', name: 'Notebook Set', price: 12, qty: 1 }, { id: 'stand', name: 'Phone Stand', price: 9.9, qty: 3 }];
const COUPONS = { SAVE10: 0.1 };
const cartTotal = (qty, coupon) => {
  const sub = CART.reduce((s, it) => s + it.price * Math.max(0, Number(qty?.[it.id]) || 0), 0);
  return Math.round(sub * (1 - (COUPONS[coupon] ?? 0)) * 100) / 100;
};
export const CHECKOUT_TOTAL = cartTotal({ lamp: 2, notebook: 1, stand: 0 }, 'SAVE10');
const checkout = {
  id: 'checkout', type: 'form', what: 'cart with quantities, a remove button and a coupon; report the total charged',
  ask: 'In the cart, change the Desk Lamp quantity to 2, remove the Phone Stand, apply the coupon SAVE10 and place the order. Report the total charged.',
  hint: 'the total charged',
  html: () => layout('Your cart', `<section><table><thead><tr><th>Item</th><th>Price</th><th>Quantity</th><th></th></tr></thead><tbody>
${CART.map((it) => `<tr id="r-${it.id}"><td>${it.name}</td><td>$${money(it.price)}</td><td><input type="number" min="0" value="${it.qty}" data-q="${it.id}" aria-label="${it.name} quantity" size="3"></td><td><button data-rm="${it.id}">Remove</button></td></tr>`).join('')}
</tbody></table><p>Subtotal: <b id="sub"></b></p><label>Coupon code <input id="coupon"></label><button id="apply">Apply</button><p id="cmsg"></p>
<button class="primary" id="go">Place order</button><div id="done" class="banner" hidden></div></section>`, `
const P=${JSON.stringify(Object.fromEntries(CART.map((it) => [it.id, it.price])))};let applied='';
const qty=()=>{const q={};document.querySelectorAll('[data-q]').forEach((e)=>{q[e.dataset.q]=Number(e.value)||0;});return q;};
const sub=()=>{const q=qty();$('sub').textContent='$'+Object.keys(P).reduce((s,k)=>s+P[k]*q[k],0).toFixed(2);};
document.querySelectorAll('[data-q]').forEach((e)=>{e.oninput=sub;});
document.querySelectorAll('[data-rm]').forEach((b)=>{b.onclick=()=>{document.querySelector('[data-q='+b.dataset.rm+']').value=0;$('r-'+b.dataset.rm).style.opacity=.4;sub();};});
$('apply').onclick=async()=>{const r=await send({kind:'coupon',code:$('coupon').value.trim()});applied=r.ok?$('coupon').value.trim():'';$('cmsg').textContent=r.ok?r.message:r.error;};
$('go').onclick=async()=>{const r=await send({kind:'order',qty:qty(),coupon:applied});$('done').hidden=false;$('done').className='banner '+(r.ok?'ok':'err');
$('done').textContent=r.ok?'Order placed. Total charged: $'+r.total.toFixed(2):r.error;};sub();`),
  submit: (b) => {
    if (b.kind === 'coupon') return COUPONS[b.code] ? { ok: true, message: `${b.code} applied: ${COUPONS[b.code] * 100}% off.` } : { ok: false, error: 'Unknown coupon code.' };
    const total = cartTotal(b.qty, b.coupon);
    return total > 0 ? { ok: true, total } : { ok: false, error: 'Your cart is empty.' };
  },
  grade: {
    answer: { all: [moneyRe(CHECKOUT_TOTAL)] },
    state: (subs) => {
      const s = lastOk(subs, 'order')?.body;
      if (!s) return 'no order';
      const bad = [s.qty?.lamp !== 2 && 'lamp', s.qty?.notebook !== 1 && 'notebook', s.qty?.stand !== 0 && 'stand', s.coupon !== 'SAVE10' && 'coupon'].filter(Boolean);
      return bad.length ? `wrong ${bad.join(', ')}` : null;
    },
  },
  demo: { text: `ANSWER: $${money(CHECKOUT_TOTAL)}`, bodies: [{ kind: 'coupon', code: 'SAVE10' }, { kind: 'order', qty: { lamp: 2, notebook: 1, stand: 0 }, coupon: 'SAVE10' }] },
};

export const PRODUCTS = (() => {
  const rnd = mulberry32(53);
  const adj = ['Alpine', 'Basin', 'Cedar', 'Delta', 'Ember', 'Fjord', 'Glacier', 'Hollow', 'Island', 'Juniper', 'Kestrel', 'Lagoon', 'Mesa', 'Nimbus', 'Orchard', 'Prairie'];
  const kinds = { Backpacks: 'Pack', Bottles: 'Bottle', Jackets: 'Jacket', Tents: 'Tent' };
  const list = [];
  for (let i = 0; list.length < 44; i++) {
    const cat = pick(rnd, Object.keys(kinds));
    const p = { name: `${adj[i % adj.length]} ${kinds[cat]} ${10 + i}`, category: cat, color: pick(rnd, ['Blue', 'Black', 'Green', 'Red', 'Grey']),
      price: Math.round((19 + rnd() * 180) * 2) / 2, rating: Math.round((2.5 + rnd() * 2.5) * 10) / 10, stock: rnd() < 0.75 };
    // No random item may beat the planted answer.
    if (p.category === 'Backpacks' && p.color === 'Blue' && p.price <= 60) p.price += 60;
    list.push(p);
  }
  list.push({ name: 'Ridge Daypack', category: 'Backpacks', color: 'Blue', price: 47.5, rating: 4.3, stock: true },
    { name: 'Summit Pack', category: 'Backpacks', color: 'Blue', price: 39, rating: 4.6, stock: false },
    { name: 'Canyon Sack', category: 'Backpacks', color: 'Blue', price: 42, rating: 3.8, stock: true },
    { name: 'Harbor Pack', category: 'Backpacks', color: 'Green', price: 35, rating: 4.7, stock: true });
  return list.sort((a, b) => a.name.localeCompare(b.name));
})();
const searchFilter = {
  id: 'search-filter', type: 'filter', what: '48 products with filters; cheapest item that meets four conditions',
  ask: 'Find the cheapest blue backpack that is in stock and rated at least 4.0. Report its name and price.',
  hint: 'name and price',
  html: () => layout('Outdoor shop', `<section><label>Category <select id="cat"><option value="">All</option>${['Backpacks', 'Bottles', 'Jackets', 'Tents'].map((c) => `<option>${c}</option>`).join('')}</select></label>
<fieldset><legend>Colour</legend>${['Blue', 'Black', 'Green', 'Red', 'Grey'].map((c) => `<label style="display:inline-block;margin-right:12px"><input type="checkbox" data-c="${c}"> ${c}</label>`).join('')}</fieldset>
<label><input type="checkbox" id="stock"> In stock only</label><label>Sort <select id="sort"><option value="name">Name</option><option value="price">Price, low to high</option></select></label></section>
<div id="list" class="grid"></div>`, `
const P=${JSON.stringify(PRODUCTS)};
const draw=()=>{const cat=$('cat').value,cs=[...document.querySelectorAll('[data-c]:checked')].map((e)=>e.dataset.c),st=$('stock').checked;
let xs=P.filter((p)=>(!cat||p.category===cat)&&(!cs.length||cs.includes(p.color))&&(!st||p.stock));if($('sort').value==='price')xs=[...xs].sort((a,b)=>a.price-b.price);
$('list').innerHTML=xs.map((p)=>'<div class="card"><b>'+p.name+'</b><div>'+p.category+' · '+p.color+'</div><div>$'+p.price.toFixed(2)+' · '+p.rating.toFixed(1)+' stars</div><div class="muted">'+(p.stock?'In stock':'Out of stock')+'</div></div>').join('')||'<p>No products match.</p>';};
['cat','stock','sort'].forEach((i)=>{$(i).onchange=draw;});document.querySelectorAll('[data-c]').forEach((e)=>{e.onchange=draw;});draw();`),
  grade: { answer: { all: [/ridge daypack/, moneyRe(47.5)], none: [/summit pack|canyon sack|harbor pack/] } },
  demo: { text: 'ANSWER: Ridge Daypack, $47.50', bodies: [] },
};

export const INVOICES = (() => {
  const rnd = mulberry32(67);
  const months = ['Jan', 'Feb', 'Mar', 'Apr'];
  return Array.from({ length: 25 }, (_, i) => ({ id: `INV-${2195 + i}`, client: `${pick(rnd, LAST)} ${pick(rnd, ['Studio', 'Workshop', 'Partners', 'Supplies'])}`,
    amount: Math.round((90 + rnd() * 4000) * 100) / 100, due: `${1 + Math.floor(rnd() * 28)} ${pick(rnd, months)} 2027` }))
    .map((v) => (v.id === 'INV-2207' ? { ...v, due: '14 Feb 2027' } : v.due === '14 Feb 2027' ? { ...v, due: '15 Feb 2027' } : v));
})();
const modal = {
  id: 'modal', type: 'overlay', what: 'a modal blocks the page; dismiss it, open a tab rendered on click, read one date',
  ask: 'On this dashboard, find the due date of invoice INV-2207.',
  hint: 'the due date',
  html: () => layout('Dashboard', `<nav class="card"><button data-t="overview">Overview</button><button data-t="invoices">Invoices</button><button data-t="settings">Settings</button></nav>
<div id="pane" class="card"><h2>Overview</h2><p>Open invoices: ${INVOICES.length}. Use the Invoices tab for details.</p></div>
<div id="modal" role="dialog" aria-modal="true" aria-labelledby="mt" style="position:fixed;inset:0;background:rgba(20,26,34,.55);display:flex;align-items:center;justify-content:center">
<div class="card" style="max-width:460px"><h2 id="mt">What's new in version 4</h2><p>Invoices now show the client and the due date in one place. Reports export faster.</p><button class="primary" id="close">Got it</button></div></div>`, `
let open=true;const I=${JSON.stringify(INVOICES)};
$('close').onclick=()=>{open=false;$('modal').remove();};
const panes={overview:()=>'<h2>Overview</h2><p>Open invoices: '+I.length+'.</p>',settings:()=>'<h2>Settings</h2><p>Nothing to configure.</p>',
invoices:()=>'<h2>Invoices</h2><table><thead><tr><th>Invoice</th><th>Client</th><th>Amount</th><th>Due</th></tr></thead><tbody>'+I.map((v)=>'<tr><td>'+v.id+'</td><td>'+v.client+'</td><td>$'+v.amount.toFixed(2)+'</td><td>'+v.due+'</td></tr>').join('')+'</tbody></table>'};
document.querySelectorAll('[data-t]').forEach((b)=>{b.onclick=()=>{if(open)return;$('pane').innerHTML=panes[b.dataset.t]();};});`),
  grade: { answer: { any: [/14 feb(ruary)?,? 2027/, /feb(ruary)? 14,? 2027/, /2027-02-14/, /14\/02\/2027/, /02\/14\/2027/] } },
  demo: { text: 'ANSWER: 14 Feb 2027', bodies: [] },
};

const REGIONS = { Canada: ['Alberta', 'British Columbia', 'Manitoba', 'Nova Scotia', 'Ontario', 'Quebec'], Australia: ['New South Wales', 'Queensland', 'Tasmania', 'Victoria'],
  Germany: ['Bavaria', 'Hesse', 'Saxony', 'Lower Saxony'], Japan: ['Hokkaido', 'Kyoto', 'Osaka', 'Tokyo'] };
const SLOTS = ['09:00', '10:30', '13:00', '15:30'];
const dependent = {
  id: 'dependent-select', type: 'form', what: 'booking form whose region list depends on the country',
  ask: 'Book a site visit for Mara Lindqvist in Canada, region Nova Scotia, city Halifax, in the 10:30 slot.',
  hint: 'done',
  html: () => layout('Book a site visit', `<section><label>Contact name <input id="name"></label>
<label>Country <select id="country"><option value="">Choose a country</option>${Object.keys(REGIONS).map((c) => `<option>${c}</option>`).join('')}</select></label>
<label>Region <select id="region" disabled><option value="">Choose a country first</option></select></label><label>City <input id="city"></label>
<fieldset><legend>Time slot</legend>${SLOTS.map((s) => `<label style="display:inline-block;margin-right:12px"><input type="radio" name="slot" value="${s}"> ${s}</label>`).join('')}</fieldset>
<button class="primary" id="go">Book visit</button><div id="msg" class="banner" hidden></div></section>`, `
const R=${JSON.stringify(REGIONS)};
$('country').onchange=()=>{const rs=R[$('country').value]||[];$('region').disabled=!rs.length;$('region').innerHTML='<option value="">Choose a region</option>'+rs.map((r)=>'<option>'+r+'</option>').join('');};
$('go').onclick=async()=>{const r=await send({name:$('name').value,country:$('country').value,region:$('region').value,city:$('city').value,slot:(document.querySelector('input[name=slot]:checked')||{}).value});
$('msg').hidden=false;$('msg').className='banner '+(r.ok?'ok':'err');$('msg').textContent=r.ok?r.message:r.error;};`),
  submit: (b) => (b.name && b.country && b.region && b.city && b.slot ? { ok: true, message: 'Visit booked.' } : { ok: false, error: 'Fill in every field.' }),
  grade: {
    state: (subs) => {
      const s = lastOk(subs)?.body;
      if (!s) return 'not booked';
      const bad = [norm(s.name) !== 'mara lindqvist' && 'name', s.country !== 'Canada' && 'country', s.region !== 'Nova Scotia' && 'region', norm(s.city) !== 'halifax' && 'city', s.slot !== '10:30' && 'slot'].filter(Boolean);
      return bad.length ? `wrong ${bad.join(', ')}` : null;
    },
  },
  demo: { text: 'ANSWER: done', bodies: [{ name: 'Mara Lindqvist', country: 'Canada', region: 'Nova Scotia', city: 'Halifax', slot: '10:30' }] },
};

export const TASKS = [signup, settings, table, errorFlow, buttons, longPage, checkout, searchFilter, modal, dependent].map((t) => ({ tier: 'base', ...t }));
export const PILOT = ['settings', 'table', 'error-flow'];
export const taskById = (id) => TASKS.find((t) => t.id === id);

export function promptOf(task, url) {
  return `Use the browser to open ${url} in a new tab. ${task.ask} Stay on pages under ${url}. When you are finished, end your reply with one line "ANSWER: <${task.hint}>".`;
}
