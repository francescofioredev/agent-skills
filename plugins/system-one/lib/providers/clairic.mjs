import { credentials } from '../config.mjs';
import { logCall } from '../log.mjs';
import { redactDeep } from '../redact.mjs';
import { callProvider, transportMode } from '../transport.mjs';
import { answersFor } from './jev.mjs';
import { cloudflareUrl } from './clef.mjs';

export const MODELS = ['clairic-flash', 'clairic'];

export async function run({
  state,
  fields,
  images,
  documents,
  reference_date,
  options,
  feature,
  sessionId,
  timeoutMs = 8000,
  model = 'clairic-flash',
}) {
  let accountId = 'replay';
  const headers = {};
  if (transportMode() !== 'replay') {
    const cred = credentials('cloudflare');
    if (!cred.ok) {
      const error = `clairic credentials: ${cred.error}`;
      logCall({ feature, provider: 'clairic', model, ms: 0, ok: false, error, session_id: sessionId ?? null });
      return { ok: false, error, ms: 0 };
    }
    accountId = cred.accountId;
    headers.Authorization = `Bearer ${cred.token}`;
  }
  const body = { model, fields: redactDeep(fields).value };
  if (state !== undefined) body.state = redactDeep(state).value;
  if (images?.length) body.images = images;
  if (documents?.length) body.documents = documents;
  if (reference_date) body.reference_date = reference_date;
  if (options) body.options = options;
  return callProvider({
    provider: 'clairic',
    model,
    url: cloudflareUrl(accountId, model),
    headers,
    body,
    timeoutMs,
    feature,
    sessionId,
    parse: (json) => {
      const r = json?.result ?? json;
      const bad = answersFor(fields, r?.answers);
      if (bad) return { ok: false, detail: bad };
      return { ok: true, payload: { result: r, answers: r.answers }, usage: r.usage, model: r.model };
    },
  });
}
