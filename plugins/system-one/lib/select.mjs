// Stub: the tools lane owns the body. Lines are 1-based; found null means unsettled.
// Returns {ok, found, p_found, keep: [[start, end]], lines_total, usage, usd}.
export async function selectLines({ text, query, feature, sessionId, maxKeep = 40 } = {}) {
  return { ok: false, error: 'not implemented' };
}
