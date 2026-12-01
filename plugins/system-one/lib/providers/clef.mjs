import { credentials } from '../config.mjs';
import { logCall } from '../log.mjs';
import { redactDeep } from '../redact.mjs';
import { callProvider, transportMode } from '../transport.mjs';
import { answersFor } from './jev.mjs';

export const MODELS = ['clef-flash', 'clef'];

export function cloudflareUrl(accountId, model) {
  return `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/cloudflare/${model}`;
}

export async function ask({ state, questions, images, feature, sessionId, timeoutMs = 6000, model = 'clef-flash' }) {
  let accountId = 'replay';
  const headers = {};
  if (transportMode() !== 'replay') {
    const cred = credentials('cloudflare');
    if (!cred.ok) {
      const error = `clef credentials: ${cred.error}`;
      logCall({ feature, provider: 'clef', model, ms: 0, ok: false, error, session_id: sessionId ?? null });
      return { ok: false, error, ms: 0 };
    }
    accountId = cred.accountId;
    headers.Authorization = `Bearer ${cred.token}`;
  }
  const body = { model, state: redactDeep(state).value, questions: redactDeep(questions).value };
  if (images?.length) body.images = images;
  return callProvider({
    provider: 'clef',
    model,
    url: cloudflareUrl(accountId, model),
    headers,
    body,
    timeoutMs,
    feature,
    sessionId,
    parse: (json) => {
      const r = json?.result ?? json;
      const bad = answersFor(questions, r?.answers);
      if (bad) return { ok: false, detail: bad };
      return { ok: true, payload: { answers: r.answers }, usage: r.usage, model: r.model };
    },
  });
}
