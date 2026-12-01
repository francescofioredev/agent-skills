import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { price } from './config.mjs';
import { logCall } from './log.mjs';

const USER_AGENT = 'system-one/0.1.0';

export function transportMode() {
  const m = process.env.SYSTEM_ONE_TRANSPORT;
  return m === 'record' || m === 'replay' ? m : 'live';
}

function canonical(v) {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])]));
  }
  return v;
}

export function requestHash(body) {
  return createHash('sha256').update(JSON.stringify(canonical(body))).digest('hex').slice(0, 16);
}

function fixturesDir() {
  return process.env.SYSTEM_ONE_FIXTURES || null;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// Returns {ok, status, json} or {ok: false, kind: 'timeout'|'network'|'fixture'|<status>, detail}.
export async function send({ url, headers = {}, body, timeoutMs = 4000, retries = 2 }) {
  const tmode = transportMode();
  const hash = requestHash(body);
  if (tmode === 'replay') {
    const dir = fixturesDir();
    if (!dir) return { ok: false, kind: 'fixture', detail: 'SYSTEM_ONE_FIXTURES not set' };
    let fx;
    try {
      fx = JSON.parse(readFileSync(join(dir, `${hash}.json`), 'utf8'));
    } catch {
      return { ok: false, kind: 'fixture', detail: `fixture missing ${hash}` };
    }
    const status = fx.status ?? 200;
    if (status >= 300) return { ok: false, kind: String(status), status, detail: errorDetail(fx.response) };
    return { ok: true, status, json: fx.response };
  }

  const deadline = Date.now() + timeoutMs;
  let last = { ok: false, kind: 'network', detail: 'no attempt' };
  for (let i = 0; i <= retries; i++) {
    const left = deadline - Date.now();
    if (left <= 0) return { ok: false, kind: 'timeout', detail: `after ${timeoutMs} ms` };
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), left);
    let res;
    let json = null;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT, ...headers },
        body: JSON.stringify(body),
        signal: ac.signal,
      });
      const text = await res.text();
      try {
        json = JSON.parse(text);
      } catch {
        json = { detail: text.slice(0, 300) };
      }
    } catch (e) {
      clearTimeout(timer);
      if (ac.signal.aborted) return { ok: false, kind: 'timeout', detail: `after ${timeoutMs} ms` };
      last = { ok: false, kind: 'network', detail: String(e?.cause?.code || e?.message || e) };
      await sleep(Math.min(200 * 2 ** i, Math.max(0, deadline - Date.now())));
      continue;
    }
    clearTimeout(timer);
    if (tmode === 'record') writeFixture(hash, body, json, res.status);
    if (res.ok) return { ok: true, status: res.status, json };
    last = { ok: false, kind: String(res.status), status: res.status, detail: errorDetail(json) };
    if (res.status !== 429 && res.status < 500) return last;
    await sleep(Math.min(200 * 2 ** i, Math.max(0, deadline - Date.now())));
  }
  return last;
}

function errorDetail(json) {
  if (!json) return 'no body';
  if (typeof json.detail === 'string') return json.detail.slice(0, 300);
  if (json.detail) return JSON.stringify(json.detail).slice(0, 300);
  if (Array.isArray(json.errors) && json.errors.length) {
    return json.errors.map((e) => e.message || JSON.stringify(e)).join('; ').slice(0, 300);
  }
  return JSON.stringify(json).slice(0, 300);
}

function writeFixture(hash, request, response, status) {
  const dir = fixturesDir();
  if (!dir) return;
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${hash}.json`), `${JSON.stringify({ request, response, status }, null, 2)}\n`);
  } catch {}
}

// Shared provider call: transport, timing, usd, one calls-*.jsonl line. `parse(json)` returns
// {ok: true, payload, usage, model} or {ok: false, detail}.
export async function callProvider({ provider, model, url, headers, body, timeoutMs, feature, sessionId, parse }) {
  const t0 = Date.now();
  let r;
  try {
    r = await send({ url, headers, body, timeoutMs });
  } catch (e) {
    r = { ok: false, kind: 'request', detail: String(e?.message || e) };
  }
  const ms = Date.now() - t0;
  let out;
  if (!r.ok) {
    out = { ok: false, error: `${provider} ${r.kind}: ${r.detail}`, ms };
  } else {
    let p;
    try {
      p = parse(r.json);
    } catch (e) {
      p = { ok: false, detail: String(e?.message || e) };
    }
    if (!p.ok) {
      out = { ok: false, error: `${provider} empty: ${p.detail}`, ms };
    } else {
      const usage = {
        input_tokens: Number(p.usage?.input_tokens) || 0,
        output_tokens: Number(p.usage?.output_tokens) || 0,
      };
      const usd = (usage.input_tokens * price(model)) / 1e6;
      out = { ok: true, ...p.payload, usage, ms, usd, model: p.model || model };
    }
  }
  logCall({
    feature,
    provider,
    model,
    ms,
    input_tokens: out.usage?.input_tokens ?? 0,
    usd: out.usd ?? 0,
    ok: out.ok,
    error: out.error ?? null,
    session_id: sessionId ?? null,
  });
  return out;
}
