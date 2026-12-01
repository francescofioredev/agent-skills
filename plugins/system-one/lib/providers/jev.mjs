import { credentials } from '../config.mjs';
import { logCall } from '../log.mjs';
import { redactDeep } from '../redact.mjs';
import { callProvider, transportMode } from '../transport.mjs';

export const MODEL = 'jev-1.14.0';
const URL = 'https://api.typesafe.ai/v1/systemone';

export function answersFor(questions, answers) {
  if (!answers || typeof answers !== 'object') return 'no answers';
  const missing = Object.keys(questions || {}).filter((q) => answers[q] == null);
  if (missing.length) return `missing answers: ${missing.join(', ')}`;
  return null;
}

export async function ask({ state, questions, feature, sessionId, timeoutMs = 4000, longContext = false }) {
  const headers = {};
  if (transportMode() !== 'replay') {
    const cred = credentials('typesafe');
    if (!cred.ok) {
      const error = `jev credentials: ${cred.error}`;
      logCall({ feature, provider: 'jev', model: MODEL, ms: 0, ok: false, error, session_id: sessionId ?? null });
      return { ok: false, error, ms: 0 };
    }
    headers.Authorization = `Bearer ${cred.key}`;
  }
  if (longContext) headers['TypeSafe-Danger-Zone-Long-Context'] = 'true';
  const body = { model: MODEL, state: redactDeep(state).value, questions: redactDeep(questions).value };
  return callProvider({
    provider: 'jev',
    model: MODEL,
    url: URL,
    headers,
    body,
    timeoutMs,
    feature,
    sessionId,
    parse: (json) => {
      const bad = answersFor(questions, json?.answers);
      if (bad) return { ok: false, detail: bad };
      return { ok: true, payload: { answers: json.answers }, usage: json.usage, model: json.model };
    },
  });
}
