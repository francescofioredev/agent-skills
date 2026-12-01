import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { allow } from './budget.mjs';
import { dataDir, isLive, mode } from './config.mjs';
import { logShadow, meter, resetMeter } from './log.mjs';

function finish(text) {
  if (text) process.stdout.write(text, () => process.exit(0));
  else process.exit(0);
}

async function readStdin() {
  if (process.stdin.isTTY) return '';
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

function withTimeout(promise, ms) {
  let timer;
  const t = new Promise((_, rej) => {
    timer = setTimeout(() => rej(new Error(`timeout after ${ms} ms`)), ms);
  });
  return Promise.race([promise, t]).finally(() => clearTimeout(timer));
}

async function runHandler(feature, handler, input, raw, { m, live, timeoutMs }) {
  const sessionId = input.session_id ?? null;
  const extra = {};
  const line = {
    mode: m,
    live,
    event: input.hook_event_name ?? null,
    session_id: sessionId,
    cwd: input.cwd ?? null,
    tool_name: input.tool_name ?? undefined,
    input_chars: raw.length,
    would: null,
    applied: false,
    ms: 0,
    provider_ms: 0,
    usd: 0,
    error: null,
  };
  const t0 = Date.now();
  let result = null;
  resetMeter();
  try {
    if (!allow(feature)) {
      line.error = 'budget';
    } else {
      const ctx = {
        mode: m,
        live,
        sessionId,
        dataDir: dataDir(),
        log: (fields) => Object.assign(extra, fields),
        budget: () => allow(feature),
      };
      result = await withTimeout(Promise.resolve().then(() => handler(input, ctx)), timeoutMs);
      line.would = result?.would ?? (result ? { action: result.action ?? 'none' } : null);
      if (result?.error) line.error = String(result.error);
    }
  } catch (e) {
    line.error = String(e?.message || e);
    result = null;
  }
  const mt = meter();
  Object.assign(line, { ms: Date.now() - t0, provider_ms: mt.provider_ms, usd: mt.usd }, extra);
  return { line, result };
}

// handler(input, ctx) -> {action, output?, would?, error?}; any failure prints nothing and exits 0.
export async function runHook(feature, handler, { timeoutMs = 3000 } = {}) {
  const fail = () => process.exit(0);
  process.on('uncaughtException', fail);
  process.on('unhandledRejection', fail);
  const argi = process.argv.indexOf('--shadow');
  try {
    if (argi !== -1) {
      const file = process.argv[argi + 1];
      let raw = '';
      try {
        raw = readFileSync(file, 'utf8');
      } finally {
        try {
          unlinkSync(file);
        } catch {}
      }
      const input = JSON.parse(raw || '{}');
      const m = mode(feature);
      const { line } = await runHandler(feature, handler, input, raw, { m, live: false, timeoutMs });
      logShadow(feature, line);
      return finish();
    }

    const m = mode(feature);
    if (m === 'off') return finish();
    const raw = await readStdin();
    const input = JSON.parse(raw || '{}');
    const live = isLive(feature, input.session_id);

    if (!live) {
      const dir = join(dataDir(), 'tmp');
      mkdirSync(dir, { recursive: true });
      const file = join(dir, `${Date.now()}-${process.pid}-${randomBytes(4).toString('hex')}.json`);
      writeFileSync(file, raw);
      const child = spawn(process.execPath, [process.argv[1], '--shadow', file], {
        detached: true,
        stdio: 'ignore',
        env: process.env,
      });
      child.on('error', () => {});
      child.unref();
      return finish();
    }

    const { line, result } = await runHandler(feature, handler, input, raw, { m, live: true, timeoutMs });
    let text = '';
    if (!line.error && result && result.action && result.action !== 'none' && result.output != null) {
      text = typeof result.output === 'string' ? result.output : JSON.stringify(result.output);
      line.applied = true;
    }
    logShadow(feature, line);
    return finish(text);
  } catch (e) {
    try {
      logShadow(feature, { mode: null, live: null, applied: false, error: `hook: ${e?.message || e}` });
    } catch {}
    return finish();
  }
}
