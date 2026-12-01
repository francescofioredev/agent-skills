#!/usr/bin/env node
// Lockup balance board: one lever varied over 3-5 values, everything else fixed, at real and small size on light and dark.
// Usage: node lockup-balance.mjs <lockup.json> <out-dir> --lever gap|ratio|align|icon-gap|mark-size [--values a,b,c] [--png] [--h 40] [--small 8]
// lockup.json (paths relative to it; every number is in H, the cap height of the wordmark):
//   { "mark": "mark.svg",
//     "wordmark": "word.svg" | { "svg": "word.svg", "capHeight": 120 } | { "text": "NAME", "font": "fonts/Display.ttf" | "Family", "weight": 400, "style": "normal", "tracking": 0.06 },
//     "secondary": same shape as wordmark (optional), "position": "below" | "above", "layout": "horizontal" | "stacked",
//     "base": { "gap": 0.2, "ratio": 0.6, "align": "left|center|right|span", "iconGap": 0.45, "markSize": null },
//     "colors": { "light": { "bg": "#f7f4ee", "ink": "#24211d" }, "dark": { "bg": "#1c1a17", "ink": "#f2ede5" } }, "recolorDark": true }
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { delimiter, dirname, extname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
const CHROME_NAMES = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'];

const LEVERS = { gap: 'gap', ratio: 'ratio', align: 'align', 'icon-gap': 'iconGap', 'mark-size': 'markSize' };
const FONT_FORMATS = { '.ttf': 'truetype', '.otf': 'opentype', '.woff': 'woff', '.woff2': 'woff2' };
const esc = (s = '') => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fail = (msg) => { console.error(msg); process.exit(2); };
const round = (n) => Math.round(n * 100) / 100;

function findChrome() {
  const candidates = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    ...(process.env.PATH || '').split(delimiter).filter(Boolean).flatMap((d) => CHROME_NAMES.map((n) => join(d, n)))];
  return candidates.find((p) => p && existsSync(p));
}

function opt(args, name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
}

function loadPart(spec, base, fonts, role) {
  if (!spec) return null;
  if (typeof spec === 'string') spec = { svg: spec };
  if (spec.svg) {
    const file = resolve(base, spec.svg);
    if (!existsSync(file)) fail(`${role}: SVG not found: ${spec.svg}`);
    const src = readFileSync(file, 'utf8');
    const m = src.match(/<svg\b([^>]*)>([\s\S]*)<\/svg>/i);
    if (!m) fail(`${role}: no <svg> root in ${spec.svg}`);
    // Keep presentation attributes of the root so inherited fills survive the unwrap.
    const attrs = [...m[1].matchAll(/\s([\w:-]+)="([^"]*)"/g)]
      .filter(([, k]) => !/^(xmlns(:\w+)?|viewBox|width|height|x|y|version|id|class)$/.test(k))
      .map(([, k, v]) => `${k}="${v}"`).join(' ');
    return { kind: 'svg', inner: m[2], attrs, capHeight: spec.capHeight || 0 };
  }
  if (spec.text) {
    let family = spec.font || 'Georgia';
    const ext = extname(family).toLowerCase();
    if (FONT_FORMATS[ext]) {
      const file = resolve(base, spec.font);
      if (!existsSync(file)) fail(`${role}: font file not found: ${spec.font}`);
      family = `lb-font-${fonts.length}`;
      fonts.push(`@font-face{font-family:"${family}";src:url(data:font/${ext.slice(1)};base64,${readFileSync(file).toString('base64')}) format("${FONT_FORMATS[ext]}")}`);
    }
    return { kind: 'text', text: spec.text, family, weight: spec.weight || 400, style: spec.style || 'normal', tracking: spec.tracking || 0, capHeight: spec.capHeight || 0 };
  }
  fail(`${role}: give "svg" or "text"`);
}

function defaultValues(lever, base, secondary) {
  const key = LEVERS[lever];
  if (lever === 'align') return secondary.kind === 'text' ? ['left', 'center', 'right', 'span'] : ['left', 'center', 'right'];
  const b = base[key];
  if (b == null) fail(`--lever ${lever}: set base.${key} in the lockup file or pass --values`);
  const steps = lever === 'gap' || lever === 'icon-gap' ? [0.5, 0.75, 1, 1.5, 2] : [0.8, 0.9, 1, 1.12, 1.25];
  return steps.map((k) => round(b * k));
}

function page(cfg, fontCss) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Lockup balance: ${esc(cfg.lever)}</title>
<style>${fontCss}
*{box-sizing:border-box}body{margin:0;background:#ecebe8;font:13px/1.4 system-ui,sans-serif;color:#333}
main{width:max-content;padding:28px 32px 32px}
h1{font-size:18px;font-weight:600;margin:0 0 4px}h1+p{margin:0 0 20px;color:#777}
.row{display:grid;grid-template-columns:repeat(4,max-content);gap:10px;margin-bottom:18px;align-items:stretch}
.label{grid-column:1/-1;font-size:13px;color:#555}.label b{font-size:15px;color:#111;margin-right:10px}.label i{color:#a05a2c;font-style:normal;margin-left:8px}
.cell{display:flex;align-items:center;justify-content:center;padding:18px 26px;border-radius:6px;position:relative}
.cell span{position:absolute;left:8px;top:5px;font-size:10px;opacity:.55}
.dark.recolor svg [fill]:not([fill="none"]){fill:currentColor!important}.dark.recolor svg [stroke]:not([stroke="none"]){stroke:currentColor!important}
.dark.recolor svg *{color:inherit}.dark.recolor svg g{fill:currentColor}
#measure{position:absolute;left:-99999px;top:0;width:10px;height:10px;overflow:visible}#export{display:none}
</style></head><body><svg id="measure" xmlns="http://www.w3.org/2000/svg"></svg><main id="board"></main><div id="export"></div>
<script>
const CFG = ${JSON.stringify(cfg)};
const NS = 'http://www.w3.org/2000/svg';
const f = (n) => Math.round(n * 1000) / 1000;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
async function measure(p) {
  if (!p) return null;
  if (p.kind === 'text') {
    const font = p.style + ' ' + p.weight + ' 100px "' + p.family + '"';
    await document.fonts.load(font, p.text);
    const c = document.createElement('canvas').getContext('2d');
    c.font = font; c.letterSpacing = (p.tracking * 100) + 'px';
    const m = c.measureText(p.text), cap = c.measureText('H').actualBoundingBoxAscent;
    return { x: -m.actualBoundingBoxLeft, y: -m.actualBoundingBoxAscent, w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight,
      h: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent, cap: p.capHeight || cap };
  }
  const host = document.getElementById('measure');
  host.innerHTML = '<g ' + p.attrs + '>' + p.inner + '</g>';
  const b = host.firstElementChild.getBBox();
  return { x: b.x, y: b.y, w: b.width, h: b.height, cap: p.capHeight || b.height };
}
function place(p, m, x, y, s, extra) {
  const t = 'translate(' + f(x - m.x * s) + ' ' + f(y - m.y * s) + ') scale(' + Number(s.toPrecision(6)) + ')';
  if (p.kind === 'text') {
    return '<g transform="' + t + '"><text x="0" y="0" font-family="' + esc(p.family) + '" font-weight="' + esc(p.weight) + '" font-style="' + esc(p.style) +
      '" font-size="100" letter-spacing="' + f(p.tracking * 100 + (extra || 0)) + '" fill="currentColor">' + esc(p.text) + '</text></g>';
  }
  return '<g transform="' + t + '"><g ' + p.attrs + '>' + p.inner + '</g></g>';
}
function compose(v, M) {
  const P = CFG.parts.wordmark, S = CFG.parts.secondary, K = CFG.parts.mark;
  const sp = 1 / M.wordmark.cap, pw = M.wordmark.w * sp, ph = M.wordmark.h * sp;
  let out = [], bw = pw, bh = ph, px = 0, py = 0;
  if (S) {
    const ss = v.ratio / M.secondary.cap; let sw = M.secondary.w * ss; const sh = M.secondary.h * ss;
    let extra = 0, align = v.align;
    const n = [...(S.text || '')].length;
    if (align === 'span') {
      if (S.kind === 'text' && n > 1 && sw < pw) { extra = (pw - sw) / ss / (n - 1); sw = pw; } else align = 'center';
    }
    bw = Math.max(pw, sw); bh = ph + v.gap + sh;
    const at = (w) => align === 'right' ? bw - w : align === 'center' || align === 'span' ? (bw - w) / 2 : 0;
    const above = CFG.position === 'above';
    py = above ? sh + v.gap : 0; px = at(pw);
    out.push({ p: S, m: M.secondary, x: at(sw), y: above ? 0 : ph + v.gap, s: ss, extra });
  }
  out.push({ p: P, m: M.wordmark, x: px, y: py, s: sp });
  let W = bw, Hh = bh, dx = 0, dy = 0;
  if (K) {
    const mh = v.markSize == null ? (CFG.layout === 'stacked' ? 2 : bh) : v.markSize;
    const ms = mh / M.mark.h, mw = M.mark.w * ms;
    if (CFG.layout === 'stacked') {
      W = Math.max(mw, bw); Hh = mh + v.iconGap + bh; dx = (W - bw) / 2; dy = mh + v.iconGap;
      out.push({ p: K, m: M.mark, x: (W - mw) / 2, y: 0, s: ms, block: false });
    } else {
      W = mw + v.iconGap + bw; Hh = Math.max(mh, bh); dx = mw + v.iconGap; dy = (Hh - bh) / 2;
      out.push({ p: K, m: M.mark, x: 0, y: (Hh - mh) / 2, s: ms, block: false });
    }
  }
  const body = out.map((o) => o.block === false ? place(o.p, o.m, o.x, o.y, o.s) : place(o.p, o.m, o.x + dx, o.y + dy, o.s, o.extra)).join('');
  const pad = 0.6;
  return { body, w: W + 2 * pad, h: Hh + 2 * pad, vb: f(-pad) + ' ' + f(-pad) + ' ' + f(W + 2 * pad) + ' ' + f(Hh + 2 * pad) };
}
function svgAt(c, hpx, attr) {
  return '<svg xmlns="' + NS + '" ' + (attr || '') + ' viewBox="' + c.vb + '"' + (hpx ? ' width="' + f(c.w * hpx) + '" height="' + f(c.h * hpx) + '"' : '') + '>' + c.body + '</svg>';
}
(async () => {
  const M = {};
  for (const k of ['wordmark', 'secondary', 'mark']) M[k] = await measure(CFG.parts[k]);
  const T = CFG.themes, rows = [], exp = [];
  CFG.variants.forEach((v, i) => {
    const c = compose(v.values, M);
    const cell = (theme, hpx, tag) => '<div class="cell ' + theme + (theme === 'dark' && CFG.recolorDark ? ' recolor' : '') +
      '" style="background:' + esc(T[theme].bg) + ';color:' + esc(T[theme].ink) + '"><span>' + tag + '</span>' + svgAt(c, hpx) + '</div>';
    rows.push('<section class="row"><div class="label"><b>' + esc(v.label) + '</b>' + esc(v.rest) + (v.base ? '<i>base</i>' : '') + '</div>' +
      cell('light', CFG.real, 'H ' + CFG.real + 'px') + cell('light', CFG.small, 'H ' + CFG.small + 'px') +
      cell('dark', CFG.real, 'dark') + cell('dark', CFG.small, 'dark small') + '</section>');
    exp.push(svgAt(c, 0, 'data-export="' + i + '"'));
  });
  document.getElementById('board').innerHTML = '<h1>Lockup balance: ' + esc(CFG.lever) + '</h1><p>One lever per board, everything else fixed. Values in H, the cap height of the wordmark.</p>' + rows.join('');
  document.getElementById('export').innerHTML = exp.join('');
  const r = document.getElementById('board').getBoundingClientRect();
  document.body.dataset.size = Math.ceil(r.width) + 'x' + Math.ceil(r.height);
  document.body.dataset.ready = '1';
})();
</script></body></html>`;
}

function main() {
  const args = process.argv.slice(2);
  const pos = args.filter((a, i) => !a.startsWith('--') && !['--lever', '--values', '--h', '--small'].includes(args[i - 1]));
  const [file, outDir] = pos;
  const lever = opt(args, '--lever');
  if (!file || !outDir || !LEVERS[lever]) fail('Usage: lockup-balance.mjs <lockup.json> <out-dir> --lever gap|ratio|align|icon-gap|mark-size [--values a,b,c] [--png] [--h 40] [--small 8]');
  if (!existsSync(file)) fail(`Lockup file not found: ${file}`);
  const spec = JSON.parse(readFileSync(file, 'utf8'));
  const base = dirname(resolve(file));
  const fonts = [];
  const parts = {
    wordmark: loadPart(spec.wordmark, base, fonts, 'wordmark'),
    secondary: loadPart(spec.secondary, base, fonts, 'secondary'),
    mark: loadPart(spec.mark, base, fonts, 'mark'),
  };
  if (!parts.wordmark) fail('lockup.json needs a "wordmark"');
  if (['gap', 'ratio', 'align'].includes(lever) && !parts.secondary) fail(`--lever ${lever} needs a "secondary" line in the lockup file`);
  if (['icon-gap', 'mark-size'].includes(lever) && !parts.mark) fail(`--lever ${lever} needs a "mark" in the lockup file`);
  const b = { gap: 0.2, ratio: 0.6, align: 'left', iconGap: 0.45, markSize: null, ...(spec.base || {}) };
  const key = LEVERS[lever];
  const raw = opt(args, '--values');
  const values = raw ? raw.split(',').map((s) => (lever === 'align' ? s.trim() : Number(s))) : defaultValues(lever, b, parts.secondary);
  if (values.length < 3 || values.length > 5) fail(`--values: give 3 to 5 values (got ${values.length})`);
  if (values.some((x) => (lever === 'align' ? !['left', 'center', 'right', 'span'].includes(x) : !Number.isFinite(x)))) fail(`--values: bad value in "${raw}"`);
  const fmt = { gap: (x) => `gap ${x} H`, ratio: (x) => `ratio ${x}`, align: (x) => `align ${x}`, iconGap: (x) => `icon gap ${x} H`, markSize: (x) => `mark ${x == null ? 'fit' : `${x} H`}` };
  const shown = Object.keys(fmt).filter((k) => (parts.secondary || !['gap', 'ratio', 'align'].includes(k)) && (parts.mark || !['iconGap', 'markSize'].includes(k)));
  const variants = values.map((x) => {
    const v = { ...b, [key]: x };
    return { values: v, base: x === b[key], label: fmt[key](x), rest: shown.filter((k) => k !== key).map((k) => fmt[k](v[k])).join(' · ') };
  });
  const col = spec.colors || {};
  const cfg = {
    lever, parts, variants, layout: spec.layout || 'horizontal', position: spec.position || 'below', recolorDark: spec.recolorDark !== false,
    real: Number(opt(args, '--h', 40)), small: Number(opt(args, '--small', 8)),
    themes: { light: { bg: '#f7f4ee', ink: '#24211d', ...(col.light || {}) }, dark: { bg: '#1c1a17', ink: '#f2ede5', ...(col.dark || {}) } },
  };
  mkdirSync(outDir, { recursive: true });
  const htmlPath = resolve(outDir, `${lever}.html`);
  writeFileSync(htmlPath, page(cfg, fonts.join('\n')));
  console.log(htmlPath);
  const chrome = findChrome();
  if (!chrome) {
    if (args.includes('--png')) fail(`No Chrome/Chromium found (set CHROME=/path). Open ${htmlPath} in a browser and screenshot it.`);
    console.log('Open the HTML in a browser to see the board; Chrome is needed for the PNG and the variant SVGs.');
    return;
  }
  const url = pathToFileURL(htmlPath).href;
  const common = ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--virtual-time-budget=8000'];
  const dom = execFileSync(chrome, [...common, '--window-size=2400,2000', '--dump-dom', url], { encoding: 'utf8', maxBuffer: 256 << 20, stdio: ['ignore', 'pipe', 'ignore'] });
  const size = dom.match(/data-size="(\d+)x(\d+)"/);
  if (!size || !/data-ready="1"/.test(dom)) fail('The board did not finish rendering in Chrome; open the HTML in a browser to see the error.');
  const style = fonts.length ? `<style>${fonts.join('')}</style>` : '';
  for (const [, i, svg] of dom.matchAll(/<svg [^>]*data-export="(\d+)"[^>]*>([\s\S]*?)<\/svg>/g)) {
    const vb = dom.match(new RegExp(`<svg [^>]*data-export="${i}"[^>]*viewBox="([^"]+)"`))?.[1] || dom.match(new RegExp(`<svg [^>]*viewBox="([^"]+)"[^>]*data-export="${i}"`))?.[1];
    const slug = String(values[i]).replace(/[^\w.-]/g, '');
    const out = join(resolve(outDir), `${lever}-${slug}.svg`);
    writeFileSync(out, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" color="${esc(cfg.themes.light.ink)}">${style}${svg}</svg>\n`);
    console.log(out);
  }
  if (args.includes('--png')) {
    const pngPath = join(resolve(outDir), `${lever}.png`);
    execFileSync(chrome, [...common, `--window-size=${size[1]},${size[2]}`, `--screenshot=${pngPath}`, url], { stdio: 'ignore' });
    console.log(pngPath);
  }
}

main();
