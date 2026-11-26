#!/usr/bin/env node
// Phase 7 by script: brand.json -> DTCG 2025.10 brand.tokens.json + tokens.css, with contrast gates.
// Usage: node tokens-build.mjs <brand.json> <out-dir> [--no-fail]
// brand.json: colors, fonts, radius as in assets/brand.example.json, plus an optional "tokens" block:
//   scales    [{name, light:[12 steps], dark:[12 steps]} | "path/to/palette-json.json"]   (palette.mjs scale --format json)
//   dark      {colorName: "#hex"}            dark-mode overrides of colors
//   semantic  {role: "colorName" | "scale.step" e.g. "brand.9"}   aliases, resolved and checked
//   pairs     [{fg, bg, min?, label?}]       extra contrast pairs (names, scale refs or hex); min defaults to 4.5
//   spacing   {name: px}   type {name: [minPx, maxPx, lineHeight, letterSpacing]}   radius {name: px}
//   shadow    {name: css}  alpha {name: css}  motion {ease: {name: [x1,y1,x2,y2]}, duration: {name: ms}}
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { contrast } from './palette.mjs';

const argv = process.argv.slice(2);
const noFail = argv.includes('--no-fail');
const [brandFile, outDir] = argv.filter((a) => !a.startsWith('--'));
if (!brandFile || !outDir) {
  console.error('Usage: tokens-build.mjs <brand.json> <out-dir> [--no-fail]');
  process.exit(2);
}
if (!existsSync(brandFile)) {
  console.error(`Not found: ${brandFile}`);
  process.exit(2);
}

const baseDir = dirname(resolve(brandFile));
let brand;
try {
  brand = JSON.parse(readFileSync(brandFile, 'utf8'));
} catch (e) {
  console.error(`${brandFile} is not valid JSON: ${e.message}`);
  process.exit(2);
}

const T = brand.tokens || {};
const problems = [];
const warnings = [];

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const normHex = (h) => {
  let x = String(h).trim().toLowerCase();
  if (!HEX.test(x)) return null;
  if (x.length === 4) x = '#' + [...x.slice(1)].map((c) => c + c).join('');
  return x;
};
const hexToRgb = (hex) => [1, 3, 5].map((i) => Math.round((parseInt(hex.slice(i, i + 2), 16) / 255) * 1000) / 1000);
const colorValue = (hex) => ({ colorSpace: 'srgb', components: hexToRgb(hex), hex });
const dim = (px) => ({ value: px, unit: 'px' });
const cssName = (s) => String(s).replace(/[^a-zA-Z0-9]+/g, '-').replace(/-+$/, '');

// colours: name -> light hex; dark overrides; scales
const light = {};
for (const [k, v] of Object.entries(brand.colors || {})) {
  const h = normHex(v);
  if (!h) problems.push(`colors.${k}: "${v}" is not a hex colour`);
  else light[k] = h;
}
if (!Object.keys(light).length) problems.push('brand.json has no colors');
const dark = {};
for (const [k, v] of Object.entries(T.dark || {})) {
  const h = normHex(v);
  if (!h) problems.push(`tokens.dark.${k}: "${v}" is not a hex colour`);
  else if (!(k in light)) problems.push(`tokens.dark.${k} overrides a colour that is not in colors`);
  else dark[k] = h;
}

const scales = {};
for (const entry of T.scales || []) {
  let s = entry;
  if (typeof entry === 'string') {
    const p = resolve(baseDir, entry);
    if (!existsSync(p)) {
      problems.push(`tokens.scales: ${entry} not found`);
      continue;
    }
    s = JSON.parse(readFileSync(p, 'utf8'));
  }
  if (!s?.name || !Array.isArray(s.light) || s.light.length !== 12) {
    problems.push('tokens.scales: each scale needs name and a 12-step light array (palette.mjs scale --format json)');
    continue;
  }
  const pick = (arr) => (Array.isArray(arr) ? arr.map((x) => normHex(x.hex ?? x)) : null);
  scales[s.name] = { light: pick(s.light), dark: pick(s.dark) };
  for (const m of ['light', 'dark']) {
    if (scales[s.name][m] && scales[s.name][m].some((x) => !x)) problems.push(`scale ${s.name}.${m} has a non-hex step`);
  }
}

const semantic = {};
// reference: "ink" | "brand.9" (scale step) | "#hex" -> hex for a mode
function colorOf(ref, mode) {
  const r = String(ref).replace(/^\{color\.(.*)\}$/, '$1');
  const h = normHex(r);
  if (h) return h;
  const m = r.match(/^([^.]+)\.(\d+)$/);
  if (m && scales[m[1]]) {
    const steps = (mode === 'dark' && scales[m[1]].dark) || scales[m[1]].light;
    return steps[+m[2] - 1] || null;
  }
  if (r in light) return (mode === 'dark' && dark[r]) || light[r];
  if (r in semantic) return colorOf(semantic[r], mode);
  return null;
}

for (const [role, ref] of Object.entries(T.semantic || {})) {
  if (colorOf(ref, 'light')) semantic[role] = String(ref);
  else problems.push(`broken alias: tokens.semantic.${role} -> "${ref}" resolves to nothing`);
}
const aliasPath = (ref) => {
  const m = String(ref).match(/^([^.]+)\.(\d+)$/);
  return m && scales[m[1]] ? `{scale.${m[1]}.${m[2]}}` : `{color.${ref}}`;
};
const aliasVar = (ref) => {
  const m = String(ref).match(/^([^.]+)\.(\d+)$/);
  return m && scales[m[1]] ? `var(--color-${cssName(m[1])}-${m[2]})` : `var(--color-${cssName(ref)})`;
};

// pure white/black refusal
const pure = (h) => h === '#ffffff' || h === '#000000';
for (const [k, v] of Object.entries(light)) if (pure(v)) warnings.push(`colors.${k} is pure ${v}: pick a tinted value (the skill bans #fff/#000 tokens)`);
for (const [k, v] of Object.entries(dark)) if (pure(v)) warnings.push(`tokens.dark.${k} is pure ${v}: pick a tinted value`);
for (const [n, s] of Object.entries(scales)) for (const m of ['light', 'dark']) (s[m] || []).forEach((v, i) => pure(v) && warnings.push(`scale ${n}.${m} step ${i + 1} is pure ${v}`));

// contrast gates
const defaultPairs = [['ink', 'paper', 'text on page'], ['muted', 'paper', 'muted text on page'],
  ['onBrand', 'brand', 'text on brand'], ['onDark', 'dark', 'text on dark']];
const pairs = defaultPairs.filter(([f, b]) => f in light && b in light).map(([fg, bg, label]) => ({ fg, bg, label, min: 4.5 }));
for (const p of T.pairs || []) pairs.push({ min: 4.5, ...p, label: p.label || `${p.fg} on ${p.bg}` });
const modes = Object.keys(dark).length || Object.values(scales).some((s) => s.dark) ? ['light', 'dark'] : ['light'];
const contrastRows = [];
for (const p of pairs) {
  for (const mode of modes) {
    const a = colorOf(p.fg, mode), b = colorOf(p.bg, mode);
    if (!a || !b) {
      problems.push(`pair "${p.label}": ${!a ? p.fg : p.bg} resolves to nothing`);
      break;
    }
    const r = contrast(a, b);
    contrastRows.push({ ...p, mode, a, b, r });
    if (r < p.min) problems.push(`contrast ${p.label} [${mode}] ${a} on ${b} = ${r.toFixed(2)}:1, needs ${p.min}:1`);
  }
}

// build the DTCG tree
const json = { $description: `${brand.name || 'Brand'} design tokens, DTCG 2025.10. Generated by tokens-build.mjs; edit brand.json instead.` };
json.color = { $type: 'color' };
for (const [k, v] of Object.entries(light)) {
  json.color[k] = { $value: colorValue(v) };
  if (dark[k]) json.color[k].$extensions = { 'com.brand.dark': colorValue(dark[k]) };
}
for (const [role, ref] of Object.entries(semantic)) json.color[role] = { $value: aliasPath(ref) };
if (Object.keys(scales).length) {
  json.scale = { $type: 'color', $description: '12-step OKLCH scales; step 9 is the solid, 11-12 are text.' };
  for (const [n, s] of Object.entries(scales)) {
    json.scale[n] = {};
    s.light.forEach((hex, i) => {
      json.scale[n][i + 1] = { $value: colorValue(hex) };
      if (s.dark) json.scale[n][i + 1].$extensions = { 'com.brand.dark': colorValue(s.dark[i]) };
    });
  }
}
const radiusScale = T.radius || (typeof brand.radius === 'number'
  ? { sm: Math.round(brand.radius * 0.6), md: brand.radius, lg: Math.round(brand.radius * 1.6), pill: 999 } : null);
if (radiusScale) {
  json.radius = { $type: 'dimension' };
  for (const [k, v] of Object.entries(radiusScale)) json.radius[k] = { $value: dim(v) };
}
const space = T.spacing || { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64, 20: 80, 24: 96 };
json.space = { $type: 'dimension' };
for (const [k, v] of Object.entries(space)) json.space[k] = { $value: dim(v) };

const fonts = {};
if (brand.fonts?.display) fonts.display = [brand.fonts.display, 'Georgia', 'serif'];
if (brand.fonts?.text) fonts.text = [brand.fonts.text, 'ui-sans-serif', 'system-ui', 'sans-serif'];
if (Object.keys(fonts).length) {
  json.font = { family: { $type: 'fontFamily' } };
  for (const [k, v] of Object.entries(fonts)) json.font.family[k] = { $value: v };
}
const type = T.type || {
  caption: [12, 12, 1.3, '0.04em'], small: [14, 14, 1.45, '0'], body: [16, 16, 1.5, '0'], lead: [18, 20, 1.5, '0'],
  h3: [22, 26, 1.25, '-0.005em'], h2: [30, 44, 1.15, '-0.01em'], h1: [40, 64, 1.05, '-0.02em'], display: [56, 96, 0.98, '-0.025em'],
};
const fluid = (min, max) => (min === max ? `${min / 16}rem`
  : `clamp(${min / 16}rem, ${((min - ((max - min) / 1050) * 390) / 16).toFixed(4)}rem + ${(((max - min) / 1050) * 100).toFixed(4)}vw, ${max / 16}rem)`);
json.font ??= {};
json.font.size = { $type: 'dimension', $description: 'Value is the max; fluid between 390 and 1440 px viewports.' };
for (const [k, [min, max, lh, ls]] of Object.entries(type)) {
  json.font.size[k] = { $value: dim(max), $extensions: { 'com.brand.fluid': { min: dim(min), max: dim(max), lineHeight: lh, letterSpacing: ls } } };
}
if (T.shadow) {
  json.shadow = { $type: 'string' };
  for (const [k, v] of Object.entries(T.shadow)) json.shadow[k] = { $value: v };
}
if (T.alpha) {
  json.alpha = { $type: 'string', $description: 'CSS colour strings with alpha; not DTCG colour objects.' };
  for (const [k, v] of Object.entries(T.alpha)) json.alpha[k] = { $value: v };
}
if (T.motion) {
  json.motion = {};
  if (T.motion.ease) {
    json.motion.ease = { $type: 'cubicBezier' };
    for (const [k, v] of Object.entries(T.motion.ease)) json.motion.ease[k] = { $value: v };
  }
  if (T.motion.duration) {
    json.motion.duration = { $type: 'duration' };
    for (const [k, v] of Object.entries(T.motion.duration)) json.motion.duration[k] = { $value: { value: v, unit: 'ms' } };
  }
}

// alias check: every {a.b.c} must land on a node with $value
let aliasCount = 0, broken = 0;
const getPath = (path) => path.split('.').reduce((n, k) => (n && typeof n === 'object' ? n[k] : undefined), json);
(function walk(node, trail) {
  if (!node || typeof node !== 'object') return;
  if (typeof node.$value === 'string' && /^\{.+\}$/.test(node.$value)) {
    aliasCount++;
    const target = getPath(node.$value.slice(1, -1));
    if (!target || target.$value === undefined) {
      broken++;
      problems.push(`broken alias at ${trail.join('.')}: ${node.$value}`);
    }
  }
  for (const [k, v] of Object.entries(node)) if (!k.startsWith('$')) walk(v, [...trail, k]);
})(json, []);

// tokens.css
const L = [];
const colorLines = (mode) => {
  const out = [];
  for (const [k, v] of Object.entries(light)) {
    if (mode === 'dark' && !dark[k]) continue;
    out.push(`  --color-${cssName(k)}: ${mode === 'dark' ? dark[k] : v};`);
  }
  for (const [n, s] of Object.entries(scales)) {
    const steps = mode === 'dark' ? s.dark : s.light;
    if (steps) steps.forEach((hex, i) => out.push(`  --color-${cssName(n)}-${i + 1}: ${hex};`));
  }
  return out;
};
const rootLines = [
  ...colorLines('light'),
  ...Object.keys(semantic).map((r) => `  --color-${cssName(r)}: ${aliasVar(semantic[r])};`),
  ...Object.entries(fonts).map(([k, v]) => `  --font-${k}: ${v.map((f) => (f.includes(' ') ? `"${f}"` : f)).join(', ')};`),
  ...Object.entries(type).flatMap(([k, [min, max, lh, ls]]) => [`  --text-${k}: ${fluid(min, max)};`, `  --text-${k}--line-height: ${lh};`, `  --text-${k}--letter-spacing: ${ls};`]),
  ...Object.entries(space).map(([k, v]) => `  --space-${k}: ${v / 16}rem;`),
  ...Object.entries(radiusScale || {}).map(([k, v]) => `  --radius-${k}: ${v}px;`),
  ...Object.entries(T.shadow || {}).map(([k, v]) => `  --shadow-${k}: ${v};`),
  ...Object.entries(T.alpha || {}).map(([k, v]) => `  --alpha-${k}: ${v};`),
  ...Object.entries(T.motion?.ease || {}).map(([k, v]) => `  --ease-${k}: cubic-bezier(${v.join(', ')});`),
  ...Object.entries(T.motion?.duration || {}).map(([k, v]) => `  --duration-${k}: ${v}ms;`),
];
L.push('/* Generated by tokens-build.mjs from brand.json. Do not edit by hand. */', ':root {', ...rootLines, '}');
const darkLines = colorLines('dark');
if (darkLines.length) {
  L.push('', '[data-theme="dark"] {', ...darkLines, '}', '',
    '@media (prefers-color-scheme: dark) {', '  :root:not([data-theme="light"]) {', ...darkLines.map((l) => '  ' + l), '  }', '}');
}
L.push('');

// report
console.log(`Contrast (${contrastRows.length} checks)`);
for (const c of contrastRows) {
  console.log(`  ${c.r >= c.min ? 'pass' : 'FAIL'}  ${c.label.padEnd(24)} [${c.mode}] ${c.a} on ${c.b}  ${c.r.toFixed(2)}:1 (min ${c.min})`);
}
console.log(`Aliases: ${aliasCount} resolved, ${broken} broken`);
for (const w of warnings) console.log(`WARN ${w}`);
for (const p of problems) console.log(`FAIL ${p}`);

const fatal = problems.length > 0 || warnings.length > 0;
if (fatal && !noFail && problems.some((p) => p.startsWith('colors') || p.startsWith('tokens.') || p.startsWith('brand.json'))) {
  console.log('Input is invalid: nothing written.');
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'brand.tokens.json'), JSON.stringify(json, null, 2) + '\n');
writeFileSync(join(outDir, 'tokens.css'), L.join('\n'));
console.log(`wrote ${join(outDir, 'brand.tokens.json')} and ${join(outDir, 'tokens.css')}`);
if (fatal && !noFail) {
  console.log('Exit 1: fix the lines above, or pass --no-fail to report only.');
  process.exit(1);
}
