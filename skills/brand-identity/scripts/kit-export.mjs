#!/usr/bin/env node
// Asset kit by script: logo SVGs -> forms x inks (SVG + PNG), favicons, maskable icon, social images.
// Usage: node kit-export.mjs <kit.json> <out-dir>      (see assets/kit.example.json; paths are relative to kit.json)
// Rasterizer: headless Chrome, else ImageMagick 7 (magick), else SVG/HTML only ("open it and screenshot").
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
const CHROME_NAMES = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'];

const run = promisify(execFile);
const [kitFile, outDir] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const die = (msg) => { console.error(msg); process.exit(2); };
if (!kitFile || !outDir) die('Usage: kit-export.mjs <kit.json> <out-dir>');
if (Number(process.versions.node.split('.')[0]) < 18) die('Node 18+ is required.');
if (!existsSync(kitFile)) die(`Not found: ${kitFile}`);

const base = dirname(resolve(kitFile));
let kit;
try { kit = JSON.parse(readFileSync(kitFile, 'utf8')); } catch (e) { die(`${kitFile} is not valid JSON: ${e.message}`); }

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const needHex = (v, where) => { if (!HEX.test(v || '')) die(`${where} must be a hex colour, got "${v}"`); return v; };

// parse a logo form
const forms = {};
for (const [name, p] of Object.entries(kit.forms || {})) {
  const file = resolve(base, p);
  if (!existsSync(file)) die(`forms.${name}: ${p} not found`);
  const svg = readFileSync(file, 'utf8');
  const root = svg.match(/<svg\b[^>]*>/i);
  if (!root) die(`forms.${name}: ${p} has no <svg> element`);
  const attr = (a) => root[0].match(new RegExp(`\\s${a}="([^"]*)"`, 'i'))?.[1];
  let vb = attr('viewBox')?.trim().split(/[\s,]+/).map(Number);
  if (!vb || vb.length !== 4 || vb.some(Number.isNaN)) {
    const w = parseFloat(attr('width')), h = parseFloat(attr('height'));
    if (!w || !h) die(`forms.${name}: ${p} needs a viewBox or width and height`);
    vb = [0, 0, w, h];
  }
  const inherited = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'fill-rule', 'clip-rule'].filter((a) => attr(a) != null).map((a) => ` ${a}="${attr(a)}"`).join('');
  const body = svg.slice(svg.indexOf('>', svg.search(/<svg\b/i)) + 1, svg.lastIndexOf('</svg>'));
  forms[name] = { vb, inner: inherited ? `<g${inherited}>${body}</g>` : body };
}
if (!Object.keys(forms).length) die('kit.json needs a "forms" map: {name: "path/to/logo.svg"}');
const inks = kit.inks && Object.keys(kit.inks).length ? kit.inks : { original: 'original' };

// recolour markup: hex = every fill/stroke/currentColor; map = exact replacements; "original" = untouched
function recolor(markup, ink) {
  if (ink === 'original') return markup;
  if (typeof ink === 'string') {
    needHex(ink, 'ink');
    return markup
      .replace(/currentColor/g, ink)
      .replace(/(fill|stroke)="(?!none|url)[^"]*"/g, `$1="${ink}"`)
      .replace(/(fill|stroke)\s*:\s*(?!none|url)[^;"}]+/g, `$1:${ink}`);
  }
  let out = markup;
  for (const [from, to] of Object.entries(ink)) {
    out = out.split(from).join(to);
  }
  return out;
}
const hexOf = (ink) => (typeof ink === 'string' && HEX.test(ink) ? ink : null);

const num = (n) => +n.toFixed(4);
const svgDoc = (w, h, body, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"${extra}>${body}</svg>\n`;

// one form scaled to width w, same aspect
function formSvg(form, ink, w) {
  const [x, y, vw, vh] = form.vb;
  const h = Math.round((w * vh) / vw);
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${vw} ${vh}">${recolor(form.inner, ink)}</svg>\n`, w, h };
}

// form centred in a W x H canvas; fit = 'box' (longest side fraction) or 'circle' (half-diagonal inside circle of diameter fraction)
function placed(form, ink, W, H, bg, amount, fit) {
  const [x, y, vw, vh] = form.vb;
  let w, h;
  if (fit === 'circle') {
    const k = (amount * Math.min(W, H)) / Math.hypot(vw, vh);
    w = vw * k; h = vh * k;
  } else {
    const k = Math.min((amount * W) / vw, (amount * H) / vh);
    w = vw * k; h = vh * k;
  }
  const bgRect = bg ? `<rect width="${W}" height="${H}" fill="${bg}"/>` : '';
  const inner = `<svg x="${num((W - w) / 2)}" y="${num((H - h) / 2)}" width="${num(w)}" height="${num(h)}" viewBox="${x} ${y} ${vw} ${vh}">${recolor(form.inner, ink)}</svg>`;
  return svgDoc(W, H, bgRect + inner);
}

// rasterizer
const SKIP_CHROME = ['magick', 'none'].includes(process.env.RASTERIZER);
const CHROME = SKIP_CHROME ? undefined : [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  ...(process.env.PATH || '').split(delimiter).filter(Boolean).flatMap((d) => CHROME_NAMES.map((n) => join(d, n)))].filter(Boolean).find((p) => existsSync(p));
let hasMagick = false;
if (!CHROME && process.env.RASTERIZER !== 'none') {
  try { await run('magick', ['-version']); hasMagick = true; } catch {}
}
const engine = CHROME ? 'chrome' : hasMagick ? 'magick' : 'none';
const work = mkdtempSync(join(tmpdir(), 'kit-export-'));
let seq = 0;

async function raster(svg, w, h, out, slot) {
  const id = seq++;
  const svgPath = join(work, `${id}.svg`);
  writeFileSync(svgPath, svg);
  if (engine === 'magick') {
    await run('magick', ['-background', 'none', '-density', '72', svgPath, '-resize', `${w}x${h}!`, `PNG32:${out}`]);
    return;
  }
  const html = join(work, `${id}.html`);
  writeFileSync(html, `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent}img{display:block}</style><img src="${pathToFileURL(svgPath)}" width="${w}" height="${h}">`);
  await run(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--default-background-color=00000000',
    `--user-data-dir=${join(work, 'profile-' + slot)}`, `--window-size=${w},${h}`, `--screenshot=${out}`, pathToFileURL(html).href], { timeout: 60000 });
}

// job queue: svg always written; png when an engine exists
const jobs = [];
const written = [];
function emit(path, svg, w, h, png = true) {
  const full = join(outDir, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(`${full}.svg`, svg);
  written.push(`${path}.svg`);
  if (png && engine !== 'none') jobs.push({ svg, w, h, out: `${full}.png`, name: `${path}.png` });
}

const widths = (name) => (Array.isArray(kit.widths) ? kit.widths : kit.widths?.[name]) || [256, 512, 1024];
for (const [fname, form] of Object.entries(forms)) {
  for (const [iname, ink] of Object.entries(inks)) {
    for (const w of widths(fname)) {
      const { svg, h } = formSvg(form, ink, w);
      emit(`logo/${fname}-${iname}-${w}`, svg, w, h);
    }
  }
}

const fav = kit.favicon;
const inkOf = (name, where) => {
  if (name && !(name in inks)) die(`${where}: ink "${name}" is not in inks`);
  return inks[name || Object.keys(inks)[0]];
};
if (fav) {
  if (!forms[fav.form]) die(`favicon.form "${fav.form}" is not in forms`);
  needHex(fav.background, 'favicon.background');
  const form = forms[fav.form], ink = inkOf(fav.ink, 'favicon.ink');
  const fill = fav.fill ?? 27 / 32, safe = fav.maskable?.safe ?? 25 / 32;
  for (const s of [16, 32, 48]) emit(`favicon/favicon-${s}`, placed(form, ink, s, s, null, fill, 'circle'), s, s);
  emit('favicon/apple-touch-icon', placed(form, ink, 180, 180, fav.background, fill, 'circle'), 180, 180);
  for (const s of [192, 512]) emit(`favicon/icon-${s}`, placed(form, ink, s, s, null, fill, 'circle'), s, s);
  emit('favicon/icon-maskable-512', placed(form, ink, 512, 512, needHex(fav.maskable?.background ?? fav.background, 'favicon.maskable.background'), safe, 'circle'), 512, 512);
  emit('favicon/favicon', placed(form, ink, 64, 64, null, fill, 'circle'), 64, 64, false);
}

const soc = kit.social;
if (soc) {
  if (!forms[soc.form]) die(`social.form "${soc.form}" is not in forms`);
  needHex(soc.background, 'social.background');
  const ink = inkOf(soc.ink, 'social.ink');
  for (const [W, H] of soc.sizes || [[1200, 630], [1080, 1080]]) {
    const form = forms[(W === H && soc.squareForm) || soc.form];
    if (!form) die(`social.squareForm "${soc.squareForm}" is not in forms`);
    emit(`social/${W === H ? 'square' : 'og'}-${W}x${H}`, placed(form, ink, W, H, soc.background, soc.fill ?? 0.55, 'box'), W, H);
  }
}

// run the queue, 4 at a time
let failed = 0;
async function worker(slot) {
  while (jobs.length) {
    const j = jobs.shift();
    try {
      await raster(j.svg, j.w, j.h, j.out, slot);
      if (!existsSync(j.out)) await raster(j.svg, j.w, j.h, j.out, slot);
      if (!existsSync(j.out)) throw new Error('rasterizer wrote nothing');
      written.push(j.name);
    } catch (e) { failed++; console.error(`raster failed: ${j.name}: ${String(e.message).split('\n')[0]}`); }
  }
}
if (jobs.length) await Promise.all([0, 1, 2, 3].map(worker));

// ICO from the three favicon PNGs (PNG-in-ICO)
if (fav && engine !== 'none') {
  const sizes = [16, 32, 48];
  const bufs = sizes.map((s) => readFileSync(join(outDir, `favicon/favicon-${s}.png`)));
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(sizes.length, 4);
  let off = head.length;
  sizes.forEach((s, i) => {
    const o = 6 + 16 * i;
    head[o] = s; head[o + 1] = s;
    head.writeUInt16LE(1, o + 4);
    head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(bufs[i].length, o + 8);
    head.writeUInt32LE(off, o + 12);
    off += bufs[i].length;
  });
  writeFileSync(join(outDir, 'favicon/favicon.ico'), Buffer.concat([head, ...bufs]));
  written.push('favicon/favicon.ico');
}

// preview page: always, so the no-rasterizer path has something to open
const imgs = written.filter((p) => /\.(png|svg)$/.test(p) && !(engine !== 'none' && p.endsWith('.svg') && written.includes(p.replace(/\.svg$/, '.png'))));
writeFileSync(join(outDir, 'kit-preview.html'), `<!doctype html><meta charset="utf-8"><title>${kit.name || 'Brand'} kit</title>
<style>body{font:14px system-ui;margin:24px;background:#888}figure{display:inline-block;margin:8px;background:repeating-conic-gradient(#ccc 0 25%,#eee 0 50%) 0 0/16px 16px;padding:8px}img{max-width:320px;max-height:240px;display:block}figcaption{font-size:11px}</style>
${imgs.map((p) => `<figure><img src="${p}"><figcaption>${p}</figcaption></figure>`).join('\n')}\n`);

rmSync(work, { recursive: true, force: true });
console.log(`Rasterizer: ${engine === 'chrome' ? 'headless Chrome' : engine === 'magick' ? 'ImageMagick' : 'none'}`);
console.log(`Wrote ${written.length} files to ${outDir} (preview: kit-preview.html)`);
if (engine === 'none') console.log('No rasterizer found (Chrome or ImageMagick 7): SVGs written. Open kit-preview.html and screenshot, or install Chrome or ImageMagick and re-run.');
if (failed) { console.error(`${failed} raster job(s) failed`); process.exit(1); }
