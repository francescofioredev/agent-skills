#!/usr/bin/env node
// Type specimen board: the brand name and text lines in each candidate font, at each size, on light and dark.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, delimiter, dirname, extname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
const CHROME_NAMES = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'];

const USAGE = 'Usage: node type-specimen.mjs <out-dir> --text "<brand name>" --fonts "Family A,Family B" [--files a.ttf,b.otf] [--sizes 16,24,48,96,160] [--png]';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const CAPS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const FIGURES = '0123456789 € % & @ ? ! ( )';
const PARAGRAPH = 'Good type carries a voice before a word is read. Set it at the size people meet it, then look at the rhythm of the lowercase, the colour of a full paragraph and the figures in a price: 1,280 € on 14 March, open 09:30–18:00. Quick brown foxes jump over lazy dogs; every letter has to hold its own.';
const W = 1440, PAD = 48, LINE = 28, LINE_H = Math.ceil(LINE * 1.35), PARA_LINES = 6, BAND_PAD = 24, ROW_GAP = 8, HEADER = 64, GAP = 40, TITLE = 96;

function fail(msg, code = 1) {
  console.error(msg);
  process.exit(code);
}

function parseArgs(argv) {
  const o = { out: null, text: 'Brand Name', fonts: [], files: [], sizes: [16, 24, 48, 96, 160], png: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--png') o.png = true;
    else if (a === '-h' || a === '--help') { console.log(USAGE); process.exit(0); }
    else if (['--text', '--fonts', '--files', '--sizes'].includes(a)) {
      const v = argv[++i];
      if (v === undefined) fail(`${a} needs a value.\n${USAGE}`, 2);
      if (a === '--text') o.text = v;
      else if (a === '--sizes') o.sizes = v.split(',').map(Number);
      else o[a.slice(2)] = v.split(',').map(s => s.trim()).filter(Boolean);
    } else if (a.startsWith('--')) fail(`Unknown option ${a}.\n${USAGE}`, 2);
    else if (!o.out) o.out = a;
    else fail(`Unexpected argument ${a}.\n${USAGE}`, 2);
  }
  if (!o.out) fail(USAGE, 2);
  if (!o.fonts.length && !o.files.length) fail(`Pass at least one font with --fonts or --files.\n${USAGE}`, 2);
  if (!o.sizes.length || o.sizes.some(s => !(s > 0 && s <= 400))) fail('--sizes takes pixel sizes between 1 and 400, comma-separated.', 2);
  o.sizes = [...new Set(o.sizes)].sort((x, y) => y - x);
  return o;
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function licenceKind(text) {
  if (/open font licen[cs]e|\bOFL\b|scripts\.sil\.org\/OFL|openfontlicense/i.test(text)) return 'SIL OFL 1.1';
  if (/apache/i.test(text)) return 'Apache 2.0';
  if (/ubuntu font licen[cs]e|\bUFL\b/i.test(text)) return 'Ubuntu Font Licence';
  return null;
}

function reservedNames(text) {
  const out = [];
  for (const m of String(text).matchAll(/Reserved\s+Font\s+Names?\s*\\?["“']([^\s"”'\\][^"”'\\]*)\\?["”']/gi)) out.push(m[1].trim());
  return [...new Set(out)];
}

async function get(url, binary = false) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) return { ok: false, status: res.status };
  return { ok: true, body: binary ? Buffer.from(await res.arrayBuffer()) : await res.text() };
}

async function googleLicence(family) {
  const slug = family.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const dir of ['ofl', 'apache', 'ufl']) {
    let r;
    try {
      r = await get(`https://raw.githubusercontent.com/google/fonts/main/${dir}/${slug}/METADATA.pb`);
    } catch {
      break;
    }
    if (!r.ok) continue;
    const lic = r.body.match(/^license:\s*"([^"]+)"/m)?.[1] || dir;
    return { kind: licenceKind(lic) || lic, rfn: reservedNames(r.body) };
  }
  return { kind: 'open licence on Google Fonts; metadata not found', rfn: [] };
}

async function googleFamily(family, id, fontsDir) {
  const url = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}&display=swap`;
  let css;
  try {
    css = await get(url);
  } catch (e) {
    fail(`Could not reach Google Fonts (${e.cause?.code || e.message}); the network may be blocked here. Download the font files and pass them with --files a.ttf,b.otf.`, 2);
  }
  if (!css.ok) fail(`Google Fonts has no family "${family}" (HTTP ${css.status}). Check the exact name on fonts.google.com.`);
  const faces = [];
  for (const [, subset, body] of css.body.matchAll(/(?:\/\*\s*([\w-]+)\s*\*\/\s*)?@font-face\s*{([^}]*)}/g)) {
    if (subset && subset !== 'latin' && subset !== 'latin-ext') continue;
    const src = body.match(/url\((https:[^)]+)\)/)?.[1];
    if (!src) continue;
    const file = `${id}-${subset || 'all'}.woff2`;
    const bin = await get(src, true);
    if (!bin.ok) fail(`Could not download ${src} (HTTP ${bin.status}).`);
    writeFileSync(join(fontsDir, file), bin.body);
    const range = body.match(/unicode-range:\s*([^;]+);/)?.[1];
    faces.push(`@font-face{font-family:'${id}';src:url('fonts/${file}') format('woff2');${range ? `unicode-range:${range};` : ''}}`);
  }
  if (!faces.length) fail(`Google Fonts returned no Latin files for "${family}".`);
  return { name: family, source: 'Google Fonts', css: faces.join('\n'), ...(await googleLicence(family)) };
}

function nameTable(buf) {
  if (buf.length < 12 || ![0x00010000, 0x4f54544f, 0x74727565].includes(buf.readUInt32BE(0))) return {};
  for (let i = 0; i < buf.readUInt16BE(4); i++) {
    const rec = 12 + i * 16;
    if (buf.toString('latin1', rec, rec + 4) !== 'name') continue;
    const off = buf.readUInt32BE(rec + 8);
    const count = buf.readUInt16BE(off + 2), strings = off + buf.readUInt16BE(off + 4);
    const out = {};
    for (let j = 0; j < count; j++) {
      const r = off + 6 + j * 12;
      const [pid, eid, lang, nid, len, so] = [0, 2, 4, 6, 8, 10].map(k => buf.readUInt16BE(r + k));
      const raw = Buffer.from(buf.subarray(strings + so, strings + so + len));
      let s;
      if ((pid === 3 || pid === 0) && len % 2 === 0) s = raw.swap16().toString('utf16le');
      else if (pid === 1 && eid === 0) s = raw.toString('latin1');
      else continue;
      if (!(nid in out) || (pid === 3 && lang === 0x409)) out[nid] = s;
    }
    return out;
  }
  return {};
}

function localFile(path, id, fontsDir) {
  if (!existsSync(path)) fail(`Not found: ${path}`);
  const ext = extname(path).toLowerCase();
  const format = { '.ttf': 'truetype', '.otf': 'opentype', '.woff': 'woff', '.woff2': 'woff2' }[ext];
  if (!format) fail(`${path}: pass a .ttf, .otf, .woff or .woff2 file.`, 2);
  const file = `${id}${ext}`;
  copyFileSync(path, join(fontsDir, file));
  const names = nameTable(readFileSync(path));
  let notice = [names[0], names[13], names[14]].filter(Boolean).join('\n');
  for (const n of ['OFL.txt', 'OFL.md', 'LICENSE.txt', 'LICENSE']) {
    const p = join(dirname(path), n);
    if (existsSync(p)) { notice += '\n' + readFileSync(p, 'utf8'); break; }
  }
  return {
    name: names[16] || names[1] || basename(path, ext),
    source: `local file ${basename(path)}`,
    css: `@font-face{font-family:'${id}';src:url('fonts/${file}') format('${format}');}`,
    kind: licenceKind(notice) || 'licence not stated in the file: check it before use',
    rfn: reservedNames(notice),
  };
}

function board(o, cands) {
  const rowH = s => Math.ceil(s * 1.3);
  const paraSize = Math.min(24, Math.max(12, o.sizes[o.sizes.length - 1]));
  const paraLH = Math.ceil(paraSize * 1.55);
  const bandH = BAND_PAD * 2 + o.sizes.reduce((t, s) => t + rowH(s), 0) + ROW_GAP * (o.sizes.length - 1);
  const textH = BAND_PAD * 2 + 3 * LINE_H + 16 + PARA_LINES * paraLH;
  const candH = HEADER + 2 * bandH + textH;
  const height = PAD * 2 + TITLE + cands.length * candH + (cands.length - 1) * GAP;
  const sections = cands.map(c => {
    const f = `'${c.id}', monospace`;
    const hint = [c.source, c.kind, c.rfn.length ? `Reserved Font Name: ${c.rfn.join(', ')}` : ''].filter(Boolean).join(' · ');
    const ladder = t => `<div class="band ${t}" style="height:${bandH}px">${o.sizes.map(s =>
      `<div class="row" style="height:${rowH(s)}px"><i style="bottom:${Math.round(s * 0.35)}px">${s}</i><span class="fit" style="font:${s}px/${rowH(s)}px ${f}">${esc(o.text)}</span></div>`).join('')}</div>`;
    const lines = t => `<div class="col ${t}">${[CAPS, LOWER, FIGURES].map(l =>
      `<div class="line fit" style="font:${LINE}px/${LINE_H}px ${f}">${esc(l)}</div>`).join('')}<p style="font:${paraSize}px/${paraLH}px ${f};height:${PARA_LINES * paraLH}px">${esc(PARAGRAPH)}</p></div>`;
    return `<section style="height:${candH}px"><header><b>${esc(c.name)}</b><span>${esc(hint)}</span></header>${ladder('light')}${ladder('dark')}<div class="split" style="height:${textH}px">${lines('light')}${lines('dark')}</div></section>`;
  }).join(`<div style="height:${GAP}px"></div>`);
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Type specimen · ${esc(o.text)}</title><style>
${cands.map(c => c.css).join('\n')}
*{box-sizing:border-box;margin:0;padding:0}
body{width:${W}px;padding:${PAD}px;background:#fff;color:#1d1d1f;font-family:-apple-system,"Segoe UI",Helvetica,Arial,sans-serif;font-synthesis:none;-webkit-font-smoothing:antialiased}
.title{height:${TITLE}px}.title h1{font-size:28px;font-weight:600}.title p{margin-top:8px;font-size:14px;color:#6e6e73}
section{overflow:hidden;border:1px solid #e5e5ea;border-radius:8px}
header{height:${HEADER}px;display:flex;align-items:baseline;gap:16px;padding:20px 24px 0}header b{font-size:20px;font-weight:600}header span{font-size:13px;color:#6e6e73}
.band{padding:${BAND_PAD}px 24px;overflow:hidden}.row{position:relative;padding-left:56px;margin-bottom:${ROW_GAP}px;white-space:nowrap}.row:last-child{margin-bottom:0}.fit{display:block;white-space:nowrap;overflow:hidden}
.row i{position:absolute;left:0;font:normal 11px/1 -apple-system,Helvetica,Arial,sans-serif;opacity:.5}
.light{background:#f6f4ef;color:#161616}.dark{background:#161616;color:#f3f1eb}
.split{display:flex}.col{flex:1;padding:${BAND_PAD}px 24px;overflow:hidden}.line{white-space:nowrap;overflow:hidden}.col p{margin-top:16px;overflow:hidden}
</style></head><body><div class="title"><h1>Type specimen · ${esc(o.text)}</h1><p>${cands.length} candidates · sizes ${o.sizes.join(', ')} px · light and dark · a glyph a font lacks shows in monospace · a line too wide is shrunk to fit and labelled with its real size</p></div>${sections}
<script>document.fonts.ready.then(() => {
  for (const e of document.querySelectorAll('.fit')) {
    const asked = parseFloat(e.style.fontSize);
    let size = asked;
    for (let i = 0; i < 4 && e.scrollWidth > e.clientWidth; i++) {
      size = Math.floor(size * e.clientWidth / e.scrollWidth * 10) / 10;
      e.style.fontSize = size + 'px';
    }
    const label = e.parentElement.querySelector('i');
    if (label && size < asked) {
      label.textContent = Math.round(size) + ' (' + asked + ')';
      label.style.bottom = Math.round(0.7 * asked - 0.35 * size) + 'px';
    }
  }
});</script></body></html>`;
  return { html, height };
}

function findChrome() {
  const candidates = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    ...(process.env.PATH || '').split(delimiter).filter(Boolean).flatMap((d) => CHROME_NAMES.map((n) => join(d, n)))];
  return candidates.find(c => c && existsSync(c));
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.fonts.length && typeof fetch !== 'function') fail('Google Fonts needs Node 18 or newer (fetch). Upgrade Node, or pass local files with --files.', 2);
  const out = resolve(o.out);
  const fontsDir = join(out, 'fonts');
  mkdirSync(fontsDir, { recursive: true });
  const cands = [];
  for (const family of o.fonts) cands.push({ id: `cand-${cands.length + 1}`, ...(await googleFamily(family, `cand-${cands.length + 1}`, fontsDir)) });
  for (const file of o.files) cands.push({ id: `cand-${cands.length + 1}`, ...localFile(resolve(file), `cand-${cands.length + 1}`, fontsDir) });
  const { html, height } = board(o, cands);
  const page = join(out, 'specimen.html');
  writeFileSync(page, html);
  console.log(`Wrote ${page}`);
  for (const c of cands) console.log(`  ${c.name}: ${c.kind}${c.rfn.length ? ` · Reserved Font Name: ${c.rfn.join(', ')}` : ''}`);
  if (!o.png) return;
  const chrome = findChrome();
  if (!chrome) fail(`No Chrome or Chromium found (set CHROME=/path): open ${page} in a browser and screenshot it.`, 2);
  const png = join(out, 'specimen.png');
  execFileSync(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--virtual-time-budget=5000',
    `--screenshot=${png}`, `--window-size=${W},${height}`, pathToFileURL(page).href], { stdio: 'ignore' });
  console.log(`Wrote ${png} (${W}x${height})`);
}

main().catch(e => fail(e.stack || String(e)));
