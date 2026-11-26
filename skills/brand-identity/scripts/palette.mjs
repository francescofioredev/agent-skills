#!/usr/bin/env node
// Brand palette tool: OKLCH tonal scales, WCAG 2 + APCA contrast, framework-default proximity.
// Usage:
//   node palette.mjs scale <hue> <chroma> [--name brand] [--format table|css|json]
//   node palette.mjs scale --anchor <#hex> [--name brand] [--format ...]
//   add --neutral for a tinted neutral scale (near-constant chroma)
//   node palette.mjs check <fg> <bg> [<fg> <bg> ...] [--no-fail]
//   node palette.mjs info <#hex> [...]

const L_LIGHT = [0.985, 0.967, 0.94, 0.912, 0.882, 0.846, 0.8, 0.74, 0.64, 0.6, 0.49, 0.28];
const L_DARK = [0.17, 0.205, 0.245, 0.28, 0.315, 0.355, 0.405, 0.48, 0.64, 0.69, 0.8, 0.94];
// Chroma as a share of the peak: low in tints, peak at the solid steps, eased for text steps.
const C_SHAPE = [0.06, 0.12, 0.25, 0.38, 0.5, 0.62, 0.75, 0.9, 1.0, 1.0, 0.95, 0.45];
// Neutrals keep their tint across the scale instead of fading to pure grey in the light steps.
const C_SHAPE_NEUTRAL = [0.55, 0.65, 0.75, 0.85, 0.9, 0.95, 1.0, 1.0, 1.0, 1.0, 1.0, 0.9];
const ROLES = ['app bg', 'subtle bg', 'component bg', 'hover bg', 'active bg', 'subtle border',
  'border', 'strong border / focus', 'solid (brand)', 'solid hover', 'low-contrast text', 'high-contrast text'];

const FRAMEWORK_DEFAULTS = {
  'tailwind indigo-500': '#6366f1', 'tailwind indigo-600': '#4f46e5', 'tailwind blue-500': '#3b82f6',
  'tailwind blue-600': '#2563eb', 'tailwind violet-500': '#8b5cf6', 'tailwind purple-600': '#9333ea',
  'tailwind emerald-500': '#10b981', 'tailwind sky-500': '#0ea5e9', 'tailwind orange-500': '#f97316',
  'tailwind rose-500': '#f43f5e', 'bootstrap primary': '#0d6efd', 'material 3 baseline': '#6750a4',
  'tailwind green-500': '#22c55e', 'tailwind red-500': '#ef4444',
  'tailwind amber-500': '#f59e0b',
};

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function oklchToLinearRgb(L, C, h) {
  const a = C * Math.cos((h * Math.PI) / 180), b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function hexToOklch(hex) {
  const [r, g, b] = parseHex(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.hypot(A, B);
  let h = (Math.atan2(B, A) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { L, C, h: C < 1e-4 ? 0 : h };
}

function parseHex(hex) {
  let x = hex.replace('#', '').trim();
  if (x.length === 3) x = [...x].map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(x)) throw new Error(`Not a hex colour: ${hex}`);
  return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16) / 255);
}

const inGamut = (rgb) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

function fitChroma(L, C, h) {
  if (inGamut(oklchToLinearRgb(L, C, h))) return C;
  let lo = 0, hi = C;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    inGamut(oklchToLinearRgb(L, mid, h)) ? (lo = mid) : (hi = mid);
  }
  return lo;
}

function toHex(L, C, h) {
  return '#' + oklchToLinearRgb(L, C, h)
    .map((v) => Math.round(Math.min(1, Math.max(0, toGamma(v))) * 255).toString(16).padStart(2, '0'))
    .join('');
}

function makeStep(L, C, h) {
  const c = fitChroma(L, C, h);
  return { L, C: c, h: ((h % 360) + 360) % 360, hex: toHex(L, c, h) };
}

function lightnessTargets(mode, anchorL) {
  const Ls = [...(mode === 'light' ? L_LIGHT : L_DARK)];
  if (anchorL == null) return { Ls, note: null };
  let L9 = anchorL, note = null;
  if (mode === 'dark' && anchorL < 0.55) {
    L9 = 0.64;
    note = `dark step 9 set to L 64% (anchor L ${(anchorL * 100).toFixed(0)}% is too dark for a dark background)`;
  }
  Ls[8] = L9;
  const light = mode === 'light';
  if (light) {
    Ls[9] = L9 - 0.04;
    Ls[10] = Math.min(Ls[10], L9 - 0.12);
    Ls[11] = Math.min(Ls[11], Ls[10] - 0.15);
  } else {
    Ls[9] = L9 + 0.05;
    Ls[10] = Math.max(Ls[10], L9 + 0.12);
    Ls[11] = Math.max(Ls[11], Ls[10] + 0.1);
  }
  // Keep the scale monotonic around the pinned step.
  for (let i = 7; i >= 0; i--) Ls[i] = light ? Math.max(Ls[i], Ls[i + 1] + 0.02) : Math.min(Ls[i], Ls[i + 1] - 0.02);
  for (let i = 9; i < 12; i++) Ls[i] = light ? Math.min(Ls[i], Ls[i - 1] - 0.03) : Math.max(Ls[i], Ls[i - 1] + 0.03);
  return { Ls: Ls.map((v) => Math.min(0.995, Math.max(0.05, v))), note, pinned: L9 === anchorL };
}

export function scale({ hue, chroma, anchor, mode = 'light', neutral = false }) {
  const a = anchor ? hexToOklch(anchor) : null;
  const h0 = a ? a.h : hue;
  const peak = a ? a.C : chroma;
  const { Ls, note, pinned } = lightnessTargets(mode, a?.L);
  // Hue drifts a few degrees warm in tints and cool in shades, as hand-tuned scales do.
  const shape = neutral ? C_SHAPE_NEUTRAL : C_SHAPE;
  const steps = Ls.map((L, i) => makeStep(L, peak * shape[i], h0 + (neutral ? 0 : (0.5 - i / 11) * 8)));
  if (a && pinned) steps[8] = { L: a.L, C: a.C, h: a.h, hex: anchor.toLowerCase() };
  steps.note = note;
  return steps;
}

const relLum = (hex) => {
  const [r, g, b] = parseHex(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export const contrast = (a, b) => {
  const x = relLum(a), y = relLum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

// APCA-W3 0.0.98G-4g. Informational only: WCAG 2 stays the compliance gate.
export function apca(text, bg) {
  const Y = (hex) => {
    const [r, g, b] = parseHex(hex).map((c) => c ** 2.4);
    let y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
    return y < 0.022 ? y + (0.022 - y) ** 1.414 : y;
  };
  const yt = Y(text), yb = Y(bg);
  if (Math.abs(yb - yt) < 0.0005) return 0;
  let out;
  if (yb > yt) {
    const s = (yb ** 0.56 - yt ** 0.57) * 1.14;
    out = s < 0.1 ? 0 : s - 0.027;
  } else {
    const s = (yb ** 0.65 - yt ** 0.62) * 1.14;
    out = s > -0.1 ? 0 : s + 0.027;
  }
  return out * 100;
}

const fmtOklch = (s) => `oklch(${(s.L * 100).toFixed(1)}% ${s.C.toFixed(3)} ${s.h.toFixed(1)})`;

function okDistance(a, b) {
  const p = hexToOklch(a), q = hexToOklch(b);
  const pa = p.C * Math.cos((p.h * Math.PI) / 180), pb = p.C * Math.sin((p.h * Math.PI) / 180);
  const qa = q.C * Math.cos((q.h * Math.PI) / 180), qb = q.C * Math.sin((q.h * Math.PI) / 180);
  return Math.hypot(p.L - q.L, pa - qa, pb - qb);
}

const BOOL_FLAGS = new Set(['neutral', 'no-fail']);

function parseArgs(argv) {
  const pos = [], opt = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const next = argv[i + 1];
      const key = argv[i].slice(2);
      if (BOOL_FLAGS.has(key)) opt[key] = true;
      else opt[key] = next === undefined || next.startsWith('--') ? true : argv[++i];
    }
    else pos.push(argv[i]);
  }
  return { pos, opt };
}

function cmdScale(pos, opt) {
  const name = opt.name || 'brand';
  const usage = 'scale needs <hue 0-360> <chroma 0-0.4> or --anchor <#hex>, e.g. scale 200 0.12 or scale --anchor #146173';
  const num = (v) => (v === undefined || String(v).trim() === '' ? NaN : Number(v));
  if (opt.anchor !== undefined && (opt.anchor === true || !String(opt.anchor).trim())) throw new Error(usage);
  const input = opt.anchor ? { anchor: opt.anchor } : { hue: num(pos[0]), chroma: num(pos[1]) };
  input.neutral = Boolean(opt.neutral);
  if (!opt.anchor && (Number.isNaN(input.hue) || Number.isNaN(input.chroma))) throw new Error(usage);
  const light = scale({ ...input, mode: 'light' }), dark = scale({ ...input, mode: 'dark' });
  const format = opt.format || 'table';
  if (format === 'json') {
    console.log(JSON.stringify({ name, light, dark }, null, 2));
    return;
  }
  if (format === 'css') {
    const block = (steps) => steps.map((s, i) => `  --color-${name}-${i + 1}: ${fmtOklch(s)}; /* ${s.hex} */`).join('\n');
    console.log(`:root {\n${block(light)}\n}\n\n[data-theme="dark"] {\n${block(dark)}\n}`);
    return;
  }
  for (const [mode, steps] of [['LIGHT', light], ['DARK', dark]]) {
    console.log(`\n${mode} ${name}${steps.note ? `  (note: ${steps.note})` : ''}`);
    steps.forEach((s, i) => console.log(`  ${String(i + 1).padStart(2)}  ${s.hex}  ${fmtOklch(s).padEnd(26)} ${ROLES[i]}`));
    const r = (a, b) => contrast(a, b).toFixed(2);
    console.log(`  checks: 11 on 2 = ${r(steps[10].hex, steps[1].hex)}  12 on 2 = ${r(steps[11].hex, steps[1].hex)}  ` +
      `9 vs 1 = ${r(steps[8].hex, steps[0].hex)}  #fff on 9 = ${r('#ffffff', steps[8].hex)}  12 on 9 = ${r(steps[11].hex, steps[8].hex)}`);
  }
}

function cmdCheck(pos, opt = {}) {
  if (pos.length < 2 || pos.length % 2) throw new Error('check needs pairs: <fg> <bg> [<fg> <bg> ...]');
  console.log('fg       bg       WCAG    AA-text AA-large/UI AAA   APCA Lc');
  let failed = false;
  for (let i = 0; i < pos.length; i += 2) {
    const [fg, bg] = [pos[i], pos[i + 1]];
    const r = contrast(fg, bg), lc = apca(fg, bg);
    const yn = (ok) => (ok ? 'pass' : 'FAIL');
    if (r < 4.5) failed = true;
    console.log(`${fg.padEnd(8)} ${bg.padEnd(8)} ${r.toFixed(2).padStart(5)}:1 ${yn(r >= 4.5).padEnd(7)} ${yn(r >= 3).padEnd(11)} ${yn(r >= 7).padEnd(5)} ${lc.toFixed(1).padStart(6)}`);
  }
  if (failed && !opt['no-fail']) process.exitCode = 1;
}

function cmdInfo(pos) {
  for (const hex of pos) {
    const o = hexToOklch(hex);
    if (o.C < 0.03) {
      console.log(`${hex}  ${fmtOklch(o)}  neutral (C < 0.03): default check skipped`);
      continue;
    }
    const near = Object.entries(FRAMEWORK_DEFAULTS)
      .map(([k, v]) => [k, v, okDistance(hex, v)])
      .sort((a, b) => a[2] - b[2])[0];
    const warn = near[2] < 0.05 ? '  <- too close to a framework default' : '';
    console.log(`${hex}  ${fmtOklch({ ...o, h: o.h })}  nearest default: ${near[0]} ${near[1]} (ΔEok ${near[2].toFixed(3)})${warn}`);
  }
}

if (process.argv[1] && process.argv[1].endsWith('palette.mjs')) {
  const [cmd, ...rest] = process.argv.slice(2);
  const { pos, opt } = parseArgs(rest);
  try {
    if (cmd === 'scale') cmdScale(pos, opt);
    else if (cmd === 'check') cmdCheck(pos, opt);
    else if (cmd === 'info') cmdInfo(pos);
    else {
      console.log('Usage: palette.mjs scale <hue> <chroma> | scale --anchor <#hex> | check <fg> <bg>... | info <#hex>...');
      process.exitCode = 2;
    }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
  }
}
