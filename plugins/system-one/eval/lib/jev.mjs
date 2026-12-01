// Minimal Jev client for eval runs while core's lib/providers/jev.mjs is not on main; same return shape, same calls-*.jsonl rows.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dataDir } from './util.mjs';

export const JEV_URL = 'https://api.typesafe.ai/v1/systemone';
export const JEV_MODEL = 'jev-1.14.0';
export const JEV_USD_PER_M_INPUT = 0.042;

function apiKey() {
  if (process.env.TYPESAFE_API_KEY) return process.env.TYPESAFE_API_KEY.trim();
  const f = path.join(os.homedir(), '.config', 'typesafe', 'api_key');
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim() : null;
}

function logCall(row) {
  try {
    const dir = dataDir();
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, `calls-${row.ts.slice(0, 10)}.jsonl`), JSON.stringify(row) + '\n');
  } catch { /* logging never fails the call */ }
}

export async function ask({ state, questions, feature, sessionId = null, timeoutMs = 4000, fetchImpl = fetch }) {
  const t0 = performance.now();
  const ms = () => Math.round(performance.now() - t0);
  const key = apiKey();
  if (!key) return { ok: false, error: 'jev credentials: TYPESAFE_API_KEY or ~/.config/typesafe/api_key missing', ms: ms() };
  let res;
  try {
    res = await fetchImpl(JEV_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', 'user-agent': 'system-one-eval' },
      body: JSON.stringify({ model: JEV_MODEL, state, questions }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    const error = e?.name === 'TimeoutError' ? `jev timeout: ${timeoutMs} ms` : `jev network: ${e?.message || e}`;
    logCall({ ts: new Date().toISOString(), feature, provider: 'jev', model: JEV_MODEL, ms: ms(), input_tokens: 0, usd: 0, ok: false, error, session_id: sessionId, account: null });
    return { ok: false, error, ms: ms() };
  }
  const body = await res.json().catch(() => null);
  const usage = body?.usage || { input_tokens: 0, output_tokens: 0 };
  const usd = ((usage.input_tokens || 0) * JEV_USD_PER_M_INPUT) / 1e6;
  const ok = res.ok && body?.answers != null;
  const error = ok ? null : `jev ${res.status}: ${String(body?.error?.message || body?.detail || 'bad response').slice(0, 200)}`;
  logCall({ ts: new Date().toISOString(), feature, provider: 'jev', model: body?.model || JEV_MODEL, ms: ms(), input_tokens: usage.input_tokens || 0, usd, ok, error, session_id: sessionId, account: null });
  return ok ? { ok, answers: body.answers, usage, ms: ms(), usd, model: body.model || JEV_MODEL } : { ok, error, ms: ms() };
}
