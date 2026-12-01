#!/usr/bin/env node
// Flat application mockups built from a brand file, rendered to HTML and (optionally) PNG via headless Chrome.
// Usage: node mockups.mjs <brand.json> <out-dir> [--only id,id,...] [--png] [--list]
// brand.logo {lockup, mark, stacked?, wordmark?}: SVG paths, loaded into brand._logos[kind] = {svg, ratio}; narrow mockups use stacked.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
const CHROME_NAMES = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'];

const TILE_W = 620, STAGE_H = 420, GAP = 20, PAD = 30, HEADER = 80, CAPTION = 40;

const esc = (s = '') => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function loadSvg(file) {
  if (!file || !existsSync(file)) return null;
  let svg = readFileSync(file, 'utf8').replace(/<\?xml[^>]*>/g, '').replace(/<!DOCTYPE[^>]*>/gi, '').trim();
  const vb = svg.match(/viewBox="([^"]+)"/);
  let ratio = 1;
  if (vb) {
    const [, , w, h] = vb[1].split(/[\s,]+/).map(Number);
    if (w && h) ratio = w / h;
  }
  svg = svg.replace(/<svg([^>]*?)\s(width|height)="[^"]*"/g, '<svg$1').replace(/<svg([^>]*?)\s(width|height)="[^"]*"/g, '<svg$1');
  return { svg, ratio };
}

// Fallback order when a brand lacks the asked kind.
const LOGO_CHAIN = { lockup: ['lockup', 'wordmark', 'mark'], stacked: ['stacked', 'lockup', 'mark'], wordmark: ['wordmark', 'lockup', 'mark'], mark: ['mark', 'lockup'] };

// size: a height in px, or [maxW, maxH] to fit a box.
function makeLogo(brand) {
  const L = (kind, color, size, extra = '') => {
    const asset = (LOGO_CHAIN[kind] || [kind, 'lockup', 'mark']).map((k) => brand._logos[k]).find(Boolean);
    const [maxW, maxH] = Array.isArray(size) ? size : [Infinity, size];
    if (!asset) {
      // Without a mark file, a mark slot gets the initial: the full name overflows square tiles.
      const text = kind === 'mark' ? [...String(brand.name || '')][0] || '' : String(brand.name || '');
      const fs = Math.round(Math.min(kind === 'mark' ? maxH : maxH * 0.7, maxW / Math.max(1, text.length) * 1.6));
      return `<span style="font-family:var(--display);font-size:${fs}px;line-height:1;color:${color};${extra}">${esc(text)}</span>`;
    }
    const h = Math.round(Math.min(maxH, maxW / asset.ratio));
    const w = Math.round(h * asset.ratio);
    const svg = asset.svg.replace('<svg', `<svg style="width:${w}px;height:${h}px;display:block"`);
    return `<span style="display:inline-block;color:${color};width:${w}px;height:${h}px;${extra}">${svg}</span>`;
  };
  // Narrow slots: the stacked lockup fitted to a box when the brand has one, else the old kind and height.
  L.narrow = (color, box, kind, h, extra = '') => (brand._logos.stacked ? L('stacked', color, box, extra) : L(kind, color, h, extra));
  return L;
}

const MOCKUPS = {
  'web-desktop': (b, L, c) => `
    <div class="frame" style="left:20px;top:20px;width:580px;height:380px;background:var(--paper)">
      <div style="height:30px;background:#e4e4e4;display:flex;align-items:center;gap:6px;padding:0 10px">
        <span class="dot"></span><span class="dot"></span><span class="dot"></span>
        <span style="margin-left:10px;background:#fff;border-radius:6px 6px 0 0;padding:6px 10px;display:flex;gap:6px;align-items:center;font:11px var(--text);color:#333">${L('mark', 'var(--brand)', 14)}${esc(b.name)}</span>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;padding:14px 22px">
        ${L('lockup', 'var(--ink)', 30)}
        <div style="display:flex;gap:16px;align-items:center;font:12px var(--text);color:var(--muted)">${(c.nav || ['About', 'Rooms', 'Contact']).map(esc).join('<span></span>')}
          <span style="background:var(--brand);color:var(--on-brand);padding:7px 12px;border-radius:var(--radius);font-weight:600">${esc(c.cta || 'Book')}</span></div>
      </div>
      <div style="display:grid;grid-template-columns:1.1fr 1fr;gap:20px;padding:18px 22px">
        <div><div style="font:500 32px/1.08 var(--display);color:var(--ink);letter-spacing:-0.01em">${esc(c.headline || b.tagline || '')}</div>
          <p style="font:13px/1.5 var(--text);color:var(--muted);margin:12px 0 16px">${esc(c.sub || '')}</p>
          <span style="background:var(--brand);color:var(--on-brand);padding:9px 14px;border-radius:var(--radius);font:600 13px var(--text)">${esc(c.cta || 'Book')}</span></div>
        <div class="photo" style="height:230px;border-radius:var(--radius)">photo</div>
      </div>
    </div>`,

  'web-mobile': (b, L, c) => `
    <div class="phone" style="left:200px">
      <div style="display:flex;justify-content:space-between;align-items:center;padding:16px 14px 10px">${L('lockup', 'var(--ink)', 22)}<span style="font:18px var(--text);color:var(--ink)">≡</span></div>
      <div class="photo" style="height:150px;margin:0 10px;border-radius:var(--radius)">photo</div>
      <div style="padding:14px"><div style="font:500 22px/1.1 var(--display);color:var(--ink)">${esc(c.headline || '')}</div>
        <p style="font:11px/1.45 var(--text);color:var(--muted);margin:8px 0 12px">${esc(c.sub || '')}</p>
        <div style="background:var(--brand);color:var(--on-brand);padding:10px;border-radius:var(--radius);font:600 12px var(--text);text-align:center">${esc(c.cta || 'Book')}</div></div>
    </div>`,

  whatsapp: (b, L, c) => `
    <div class="phone" style="left:200px;background:#efe9e1">
      <div style="background:var(--dark);padding:26px 10px 10px;display:flex;align-items:center;gap:8px">
        <span style="width:34px;height:34px;border-radius:50%;background:var(--brand);display:flex;align-items:center;justify-content:center">${L('mark', 'var(--on-brand)', 18)}</span>
        <span style="font:600 12px var(--text);color:var(--on-dark)">${esc(b.name)}<br><span style="font-weight:400;opacity:.75">${esc(c.chatStatus || 'online')}</span></span></div>
      <div style="padding:12px;display:grid;gap:8px;font:11px/1.4 var(--text)">
        <div style="background:#fff;padding:8px 10px;border-radius:8px;max-width:80%;color:#222">${esc(c.chatIn || 'Hi! Is the apartment free next weekend?')}</div>
        <div style="background:var(--surface);padding:8px 10px;border-radius:8px;max-width:80%;justify-self:end;color:var(--ink)">${esc(c.chatOut || 'Yes, Friday to Sunday is free. Shall I hold it for you?')}</div>
      </div>
    </div>`,

  social: (b, L, c) => `
    <div style="position:absolute;left:40px;top:120px;width:160px;height:160px;border-radius:50%;background:var(--brand);display:flex;align-items:center;justify-content:center">${L('mark', 'var(--on-brand)', 80)}</div>
    <div style="position:absolute;left:250px;top:40px;width:330px;height:330px;background:var(--brand);color:var(--on-brand);padding:26px;display:flex;flex-direction:column;justify-content:space-between">
      ${L('mark', 'var(--on-brand)', 34)}
      <div style="font:500 30px/1.1 var(--display)">${esc(c.post || c.headline || '')}</div>
      <div style="font:12px var(--text);opacity:.85">${esc(c.handle || '@' + b.name.toLowerCase())}</div></div>`,

  'app-icon': (b, L) => `
    <div style="position:absolute;inset:0;background:var(--dark)"></div>
    <div style="position:absolute;left:60px;top:70px;display:grid;grid-template-columns:repeat(4,96px);gap:28px 36px">
      ${Array.from({ length: 7 }, () => '<span style="width:96px;height:96px;border-radius:22px;background:rgba(255,255,255,.12)"></span>').join('')}
      <span style="width:96px;height:96px;border-radius:22px;background:var(--brand);display:flex;align-items:center;justify-content:center">${L('mark', 'var(--on-brand)', 56)}</span></div>
    <div style="position:absolute;right:40px;bottom:30px;display:flex;gap:16px;align-items:end">
      <span style="width:58px;height:58px;border-radius:13px;background:var(--brand);display:flex;align-items:center;justify-content:center">${L('mark', 'var(--on-brand)', 34)}</span>
      <span style="width:29px;height:29px;border-radius:7px;background:var(--brand);display:flex;align-items:center;justify-content:center">${L('mark', 'var(--on-brand)', 17)}</span></div>`,

  favicon: (b, L) => `
    <div style="position:absolute;left:40px;top:60px;width:540px;background:#dedede;border-radius:10px 10px 0 0;padding:8px 8px 0;display:flex;gap:4px">
      <span style="background:#fff;border-radius:8px 8px 0 0;padding:8px 12px;display:flex;gap:8px;align-items:center;font:12px system-ui;color:#222;width:200px">${L('mark', 'var(--brand)', 16)}${esc(b.name)}</span>
      <span style="padding:8px 12px;display:flex;gap:8px;align-items:center;font:12px system-ui;color:#555;width:160px"><span style="width:16px;height:16px;background:#999;border-radius:3px"></span>Other tab</span></div>
    <div style="position:absolute;left:40px;top:140px;font:12px var(--text);color:var(--muted)">actual size: 16 · 32 · 180 (apple-touch)</div>
    <div style="position:absolute;left:40px;top:170px;display:flex;gap:30px;align-items:end">
      ${L('mark', 'var(--brand)', 16)}${L('mark', 'var(--brand)', 32)}
      <span style="width:180px;height:180px;background:var(--brand);border-radius:40px;display:flex;align-items:center;justify-content:center">${L.narrow('var(--on-brand)', [140, 130], 'mark', 110)}</span></div>`,

  'business-card': (b, L, c) => `
    <div class="card" style="left:20px;top:100px;width:280px;height:176px;background:var(--brand);display:flex;align-items:center;justify-content:center">${L('lockup', 'var(--on-brand)', 64)}</div>
    <div class="card" style="left:320px;top:100px;width:280px;height:176px;background:var(--paper);padding:20px;display:flex;flex-direction:column;justify-content:space-between">
      <div><div style="font:600 14px var(--text);color:var(--ink)">${esc(c.person || '')}</div><div style="font:11px var(--text);color:var(--muted)">${esc(c.role || '')}</div></div>
      <div style="display:flex;justify-content:space-between;align-items:end"><div style="font:10px/1.5 var(--text);color:var(--ink)">${[c.phone, c.email, c.url].filter(Boolean).map(esc).join('<br>')}</div>${L('mark', 'var(--brand)', 26)}</div></div>`,

  letterhead: (b, L, c) => `
    <div class="card" style="left:150px;top:10px;width:320px;height:420px;background:#fff;padding:28px;border-radius:2px">
      <div style="display:flex;justify-content:space-between;align-items:start">${L('lockup', 'var(--ink)', 36)}
        <div style="font:8px/1.5 var(--text);color:var(--muted);text-align:right">${[c.address, c.phone, c.email, c.url].filter(Boolean).map(esc).join('<br>')}</div></div>
      <div style="font:9px var(--text);color:var(--muted);margin-top:40px">${esc(c.date || '6 November 2026')}</div>
      <div style="font:600 10px var(--text);color:var(--ink);margin-top:14px">${esc(c.letterTitle || 'Re: your booking')}</div>
      ${[96, 100, 88, 100, 70, 0, 100, 92, 60].map((w) => (w ? `<div style="height:5px;width:${w}%;background:#e6e3de;margin-top:9px;border-radius:2px"></div>` : '<div style="height:10px"></div>')).join('')}
      <div style="position:absolute;left:28px;right:28px;bottom:18px;border-top:1px solid var(--brand);padding-top:6px;font:7px var(--text);color:var(--muted)">${esc(c.legal || '')}</div></div>`,

  sign: (b, L, c) => `
    <div style="position:absolute;inset:0;background:#d8d1c4"></div>
    <div style="position:absolute;left:60px;top:60px;width:500px;height:110px;background:var(--dark);display:flex;align-items:center;justify-content:center">${L('lockup', 'var(--on-dark)', 74)}</div>
    <div style="position:absolute;left:220px;top:200px;width:180px;height:220px;background:#3b3632;border:8px solid #2a2622;border-bottom:0"></div>
    <div style="position:absolute;left:90px;top:220px;width:90px;height:90px;border-radius:50%;background:var(--brand);display:flex;align-items:center;justify-content:center;box-shadow:0 2px 0 #0003">${L('mark', 'var(--on-brand)', 48)}</div>`,

  'door-plate': (b, L, c) => `
    <div style="position:absolute;inset:0;background:#cfc8bb"></div>
    <div style="position:absolute;left:160px;top:70px;width:300px;height:280px;background:var(--surface);border:1px solid #0002;padding:30px;display:flex;flex-direction:column;justify-content:space-between;box-shadow:0 3px 0 #0002">
      ${L('lockup', 'var(--ink)', 70)}
      <div style="font:11px/1.6 var(--text);color:var(--ink);border-top:1px solid var(--ink);padding-top:10px">${(c.plate || [b.name]).map(esc).join('<br>')}</div></div>`,

  'wine-bottle': (b, L, c) => `
    <svg viewBox="0 0 160 400" style="position:absolute;left:230px;top:10px;width:160px;height:400px">
      <path d="M66 8h28v10h-2v90c0 46 38 62 38 92v186c0 8-6 14-14 14H44c-8 0-14-6-14-14V200c0-30 38-46 38-92V18h-2z" fill="${b.bottle || '#1f2a22'}"/>
      <rect x="66" y="8" width="28" height="64" fill="var(--brand)"/></svg>
    <div style="position:absolute;left:266px;top:248px;width:88px;height:112px;background:var(--paper);display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:8px 4px;text-align:center">
      ${L.narrow('var(--ink)', [78, 58], 'lockup', [78, 36])}
      <div style="font:600 7px/1.2 var(--display);color:var(--ink)">${esc(c.product || '')}</div>
      <div style="font:5px/1.3 var(--text);color:var(--muted)">${esc(c.productDetail || '')}</div></div>
    <div style="position:absolute;left:430px;top:300px;font:11px var(--text);color:var(--muted)">75cl, true proportion</div>`,

  jar: (b, L, c) => `
    <svg viewBox="0 0 200 260" style="position:absolute;left:210px;top:80px;width:200px;height:260px">
      <rect x="44" y="10" width="112" height="34" rx="6" fill="var(--brand)"/>
      <rect x="30" y="44" width="140" height="206" rx="26" fill="${b.jarFill || '#b98a2e'}" opacity=".9"/></svg>
    <div style="position:absolute;left:255px;top:170px;width:110px;height:110px;border-radius:50%;background:var(--paper);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;text-align:center">
      ${L.narrow('var(--brand)', [72, 48], 'mark', 28)}<div style="font:600 9px var(--display);color:var(--ink)">${esc(c.jarProduct || c.product || '')}</div>
      <div style="font:6px var(--text);color:var(--muted)">${esc(c.jarDetail || '')}</div></div>`,

  'wrap-sticker': (b, L, c) => `
    <div style="position:absolute;inset:0;background:#c9a978;display:grid;grid-template-columns:repeat(8,1fr);place-items:center;opacity:.95">
      ${Array.from({ length: 40 }, (_, i) => `<span style="opacity:.35;transform:rotate(${i % 2 ? 0 : 0}deg)">${L('mark', 'var(--ink)', 26)}</span>`).join('')}</div>
    <div style="position:absolute;left:230px;top:120px;width:170px;height:170px;border-radius:50%;background:var(--brand);border:5px solid var(--paper);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px">
      ${L('mark', 'var(--on-brand)', 52)}<span style="font:600 12px var(--display);color:var(--on-brand)">${esc(b.name)}</span></div>`,

  'price-tag': (b, L, c) => `
    <div class="card" style="left:150px;top:110px;width:320px;height:190px;background:var(--paper);padding:20px 24px;display:flex;flex-direction:column;justify-content:space-between;border-left:10px solid var(--brand)">
      <div style="display:flex;justify-content:space-between">${L.narrow('var(--brand)', [110, 56], 'mark', 26)}<span style="font:10px var(--text);color:var(--muted)">${esc(c.origin || '')}</span></div>
      <div style="font:500 22px/1.1 var(--display);color:var(--ink)">${esc(c.tagProduct || c.product || '')}</div>
      <div style="font:600 34px var(--text);color:var(--ink);font-variant-numeric:tabular-nums">${esc(c.price || '')} <span style="font:400 14px var(--text);color:var(--muted)">${esc(c.unit || '')}</span></div></div>`,

  apron: (b, L) => `
    <svg viewBox="0 0 240 380" style="position:absolute;left:190px;top:20px;width:240px;height:380px">
      <path d="M88 70C88 20 152 20 152 70" fill="none" stroke="var(--dark)" stroke-width="7"/>
      <path d="M40 170L8 190M200 170l32 20" stroke="var(--dark)" stroke-width="6"/>
      <path d="M84 66h72v40c0 30 24 50 44 64v196H40V170c20-14 44-34 44-64z" fill="var(--dark)"/></svg>
    <div style="position:absolute;left:285px;top:110px">${L('mark', 'var(--on-dark)', 50)}</div>`,

  tote: (b, L) => `
    <svg viewBox="0 0 260 340" style="position:absolute;left:180px;top:40px;width:260px;height:340px">
      <path d="M80 90V40a50 50 0 0 1 100 0v50" fill="none" stroke="#bfb39f" stroke-width="10"/>
      <rect x="20" y="90" width="220" height="250" fill="#ebe3d4"/></svg>
    <div style="position:absolute;left:240px;top:190px">${L('lockup', 'var(--ink)', 90)}</div>`,

  menu: (b, L, c) => `
    <div class="card" style="left:160px;top:10px;width:300px;height:400px;background:var(--paper);padding:26px 26px;display:flex;flex-direction:column;gap:10px">
      <div style="display:flex;justify-content:center">${L('lockup', 'var(--ink)', 50)}</div>
      <div style="font:500 15px var(--display);color:var(--brand);text-align:center;margin-top:6px">${esc(c.menuTitle || 'Menu')}</div>
      ${(c.menu || [['Dish', '12']]).map(([n, p, d]) => `<div style="display:flex;gap:6px;align-items:baseline;font:12px var(--text);color:var(--ink)"><span>${esc(n)}</span><span style="flex:1;border-bottom:1px dotted var(--muted)"></span><span style="font-variant-numeric:tabular-nums">${esc(p)}</span></div>${d ? `<div style="font:10px var(--text);color:var(--muted);margin-top:-6px">${esc(d)}</div>` : ''}`).join('')}</div>`,

  'key-card': (b, L, c) => `
    <div class="card" style="left:40px;top:120px;width:300px;height:190px;background:var(--brand);padding:20px;display:flex;flex-direction:column;justify-content:space-between">
      ${L.narrow('var(--on-brand)', [150, 96], 'mark', 40)}<div style="font:12px var(--text);color:var(--on-brand)">${esc(c.room || 'Room 12')}</div></div>
    <div style="position:absolute;left:400px;top:90px;width:120px;height:240px;border-radius:60px 60px 18px 18px;background:var(--paper);box-shadow:0 2px 6px #0003;display:flex;flex-direction:column;align-items:center;padding-top:22px;gap:30px">
      <span style="width:18px;height:18px;border-radius:50%;background:#0002"></span>${L.narrow('var(--brand)', [92, 92], 'mark', 46)}
      <span style="font:500 30px var(--display);color:var(--ink)">${esc((c.room || '12').replace(/\D/g, '') || '12')}</span></div>`,

  'email-signature': (b, L, c) => `
    <div class="card" style="left:40px;top:40px;width:540px;height:340px;background:#fff;padding:24px;font:12px/1.5 system-ui;color:#333">
      <div style="color:#888;font-size:11px">To: guest@example.com · Subject: ${esc(c.letterTitle || 'Your booking')}</div>
      ${[100, 96, 70].map((w) => `<div style="height:6px;width:${w}%;background:#eee;margin-top:14px;border-radius:2px"></div>`).join('')}
      <div style="margin-top:30px;display:flex;gap:16px;align-items:center;border-top:1px solid #eee;padding-top:16px">
        ${L('mark', 'var(--brand)', 44)}
        <div><div style="font:600 13px var(--text);color:var(--ink)">${esc(c.person || '')}</div><div style="font:11px var(--text);color:var(--muted)">${esc(c.role || '')} · ${esc(b.name)}</div>
        <div style="font:11px var(--text);color:var(--brand)">${[c.phone, c.url].filter(Boolean).map(esc).join(' · ')}</div></div></div></div>`,

  'pitch-slide': (b, L, c) => `
    <div class="card" style="left:30px;top:52px;width:560px;height:315px;background:var(--dark);padding:34px;display:flex;flex-direction:column;justify-content:space-between">
      ${L('mark', 'var(--on-dark)', 30)}
      <div style="font:500 34px/1.08 var(--display);color:var(--on-dark);max-width:80%">${esc(c.headline || '')}</div>
      <div style="display:flex;justify-content:space-between;font:11px var(--text);color:var(--on-dark);opacity:.75"><span>${esc(b.name)}</span><span>01</span></div></div>`,
};

const CAPTIONS = {
  'web-desktop': 'website, desktop', 'web-mobile': 'website, phone', whatsapp: 'chat header', social: 'social avatar + post',
  'app-icon': 'app / home-screen icon', favicon: 'favicon and tab', 'business-card': 'business card, front and back',
  letterhead: 'letterhead', sign: 'shop sign and wall roundel', 'door-plate': 'door plate', 'wine-bottle': 'wine label and capsule',
  jar: 'jar label (oil, honey, preserves)', 'wrap-sticker': 'wrapping paper + sticker', 'price-tag': 'price tag', apron: 'apron / uniform',
  tote: 'tote bag', menu: 'menu card', 'key-card': 'key card + key tag', 'email-signature': 'email signature', 'pitch-slide': 'presentation slide',
};

function findChrome() {
  const candidates = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    ...(process.env.PATH || '').split(delimiter).filter(Boolean).flatMap((d) => CHROME_NAMES.map((n) => join(d, n)))];
  return candidates.find((p) => p && existsSync(p));
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--list')) {
    Object.keys(MOCKUPS).forEach((k) => console.log(`${k.padEnd(16)} ${CAPTIONS[k]}`));
    return;
  }
  const [brandFile, outDir] = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--only');
  if (!brandFile || !outDir) {
    console.error('Usage: mockups.mjs <brand.json> <out-dir> [--only id,id] [--png] [--list]');
    process.exit(2);
  }
  const brand = JSON.parse(readFileSync(brandFile, 'utf8'));
  const base = dirname(resolve(brandFile));
  brand._logos = {};
  for (const [k, v] of Object.entries(brand.logo || {})) brand._logos[k] = loadSvg(resolve(base, v));
  const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : Object.keys(MOCKUPS);
  const unknown = only.filter((id) => !MOCKUPS[id]);
  if (unknown.length) {
    console.error(`Unknown mockup id(s): ${unknown.join(', ')}. Run with --list.`);
    process.exit(2);
  }
  const col = brand.colors || {};
  const fonts = brand.fonts || {};
  const L = makeLogo(brand);
  const copy = brand.copy || {};
  const tiles = only.map((id) => `<figure class="tile"><div class="stage">${MOCKUPS[id](brand, L, copy)}</div><figcaption>${esc(id)} · ${esc(CAPTIONS[id])}</figcaption></figure>`).join('\n');
  const rows = Math.ceil(only.length / 2);
  const width = PAD * 2 + TILE_W * 2 + GAP;
  const height = HEADER + rows * (STAGE_H + CAPTION + GAP) + PAD;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(brand.name)} applications</title>
${fonts.googleFonts ? `<link rel="stylesheet" href="${esc(fonts.googleFonts)}">` : ''}
<style>
:root{--paper:${col.paper || '#f7f4ee'};--surface:${col.surface || '#ece6dc'};--ink:${col.ink || '#24211d'};--muted:${col.muted || '#6a645b'};
--brand:${col.brand || '#2f6b5e'};--on-brand:${col.onBrand || '#f7f4ee'};--accent:${col.accent || col.brand || '#2f6b5e'};--dark:${col.dark || '#1c1a17'};--on-dark:${col.onDark || '#f2ede5'};
--display:${fonts.display ? `"${fonts.display}", ` : ''}Georgia, serif;--text:${fonts.text ? `"${fonts.text}", ` : ''}system-ui, sans-serif;--radius:${brand.radius ?? 8}px}
*{box-sizing:border-box}body{margin:0;background:#e9e7e3;font-family:var(--text);width:${width}px}
header{height:${HEADER}px;padding:24px ${PAD}px 0;font:600 18px var(--text);color:#333}header span{font-weight:400;color:#777;font-size:13px;margin-left:10px}
main{display:grid;grid-template-columns:repeat(2,${TILE_W}px);gap:${GAP}px;padding:0 ${PAD}px ${PAD}px}
.tile{margin:0}.stage{position:relative;width:${TILE_W}px;height:${STAGE_H}px;background:#f3f1ed;overflow:hidden;border-radius:6px}
figcaption{height:${CAPTION}px;padding-top:8px;font:12px system-ui;color:#555}
.frame{position:absolute;border-radius:8px;overflow:hidden;box-shadow:0 6px 24px #0002}
.phone{position:absolute;top:0;width:220px;height:420px;border-radius:28px;border:8px solid #111;background:var(--paper);overflow:hidden}
.card{position:absolute;box-shadow:0 4px 14px #0002;border-radius:4px;overflow:hidden}
.photo{background:repeating-linear-gradient(45deg,var(--surface) 0 10px,transparent 10px 20px);border:1px solid #0001;display:flex;align-items:center;justify-content:center;font:11px system-ui;color:var(--muted)}
.dot{width:10px;height:10px;border-radius:50%;background:#c4c4c4}
</style></head><body><header>${esc(brand.name)}<span>flat application mockups, built from brand tokens</span></header><main>${tiles}</main></body></html>`;
  mkdirSync(outDir, { recursive: true });
  const htmlPath = join(outDir, 'mockups.html');
  writeFileSync(htmlPath, html);
  console.log(htmlPath);
  if (args.includes('--png')) {
    const chrome = findChrome();
    if (!chrome) {
      console.error('No Chrome/Chromium found (set CHROME=/path). Open the HTML in a browser and screenshot it instead.');
      process.exit(2);
    }
    const pngPath = join(resolve(outDir), 'mockups.png');
    execFileSync(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
      '--virtual-time-budget=8000', `--window-size=${width},${height}`, `--screenshot=${pngPath}`, pathToFileURL(resolve(htmlPath)).href],
    { stdio: 'ignore' });
    console.log(pngPath);
  }
}

main();
