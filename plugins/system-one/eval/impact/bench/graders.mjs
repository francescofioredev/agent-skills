// Graders: regex specs applied to the answer line, or to the whole reply when the line is missing.
export function answerOf(text) {
  const lines = String(text ?? '').split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = lines[i].match(/^\W*ANSWER\W*:?\s*(.*)$/i);
    if (m && /answer/i.test(lines[i].slice(0, 16))) return { answer: m[1].trim(), answer_line: true };
  }
  return { answer: String(text ?? ''), answer_line: false };
}

const asRe = (x) => (x instanceof RegExp ? new RegExp(x.source, x.flags.replace(/[gyi]/g, '') + 'i') : new RegExp(x, 'i'));

export function grade(spec, text) {
  const { answer, answer_line } = answerOf(text);
  const all = (spec.all ?? []).map(asRe);
  const any = (spec.any ?? []).map(asRe);
  const none = (spec.none ?? []).map(asRe);
  const missing = all.filter((r) => !r.test(answer)).map(String);
  const anyOk = !any.length || any.some((r) => r.test(answer));
  const hits = none.filter((r) => r.test(answer)).map(String);
  return { success: !missing.length && anyOk && !hits.length, answer_line, missing, forbidden: hits, any_ok: anyOk };
}
