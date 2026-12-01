import { readFileSync, statSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { secretSource } from '../../../lib/redact.mjs';

export const MAX_TEXT_BYTES = 4 * 1024 * 1024;
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.pdf': 'application/pdf' };

export function fail(error) {
  return { ok: false, error };
}

// Text from `text`, else the file at `path` (relative to the server's cwd).
export function readSource(args, key = 'path') {
  if (typeof args.text === 'string' && args.text.length) return { ok: true, text: args.text, path: null };
  const p = args[key];
  if (typeof p !== 'string' || !p) return fail('give text or path');
  const abs = resolve(p);
  if (secretSource(abs)) return fail(`refused: ${p} looks like a secrets file`);
  let st;
  try {
    st = statSync(abs);
  } catch {
    return fail(`no such file: ${p}`);
  }
  if (!st.isFile()) return fail(`not a file: ${p}`);
  if (st.size > MAX_TEXT_BYTES) return fail(`file too large: ${st.size} bytes, at most ${MAX_TEXT_BYTES}`);
  return { ok: true, text: readFileSync(abs, 'utf8'), path: abs };
}

export function dataUrl(p) {
  const mime = MIME[extname(p).toLowerCase()];
  if (!mime) return fail(`unsupported file type: ${p} (png, jpeg, webp or pdf)`);
  if (secretSource(resolve(p))) return fail(`refused: ${p} looks like a secrets file`);
  let buf;
  try {
    buf = readFileSync(resolve(p));
  } catch {
    return fail(`no such file: ${p}`);
  }
  return { ok: true, mime, bytes: buf.length, pages: mime === 'application/pdf' ? pdfPages(buf) : 1, url: `data:${mime};base64,${buf.toString('base64')}` };
}

// Page objects in the file body; a PDF that hides them in compressed streams counts as one page.
export function pdfPages(buf) {
  return Math.max(1, (buf.toString('latin1').match(/\/Type\s*\/Page(?![A-Za-z])/g) || []).length);
}

// Provider errors keep their text; a missing Cloudflare credential gets the wording the docs promise.
export function providerError(error) {
  const e = String(error || 'error');
  const m = e.match(/^(\w+) credentials: cloudflare credentials missing: (.*)$/s);
  if (m) return `Cloudflare credentials missing for ${m[1]}: ${m[2]}`;
  return e;
}

export const round = (x, d = 3) => (x == null || !Number.isFinite(Number(x)) ? null : Math.round(Number(x) * 10 ** d) / 10 ** d);

export const lineText = (lines, [s, e]) => lines.slice(s - 1, e).map((l, i) => `${s + i}: ${l}`).join('\n');
