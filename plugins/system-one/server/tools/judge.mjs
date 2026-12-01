import { createHash } from 'node:crypto';
import { ask as clefAsk } from '../../lib/providers/clef.mjs';
import { ask as jevAsk } from '../../lib/providers/jev.mjs';
import { AUTO_ACCEPT, NOUL_HIGH, NOUL_LOW, judgeQuestion } from '../../lib/questions/tools.mjs';
import { dataUrl, fail, providerError, readSource, round } from './_shared/io.mjs';

const MAX_TEXT_CHARS = 100000;

export default {
  name: 'judge',
  description:
    'Use instead of reading and deciding yourself, or spawning a subagent, when a text, file or up to 4 images needs a yes/no answer, a pick from options or a score on a scale. Returns the answer with calibrated probabilities and an unsettled flag; unsettled means decide it yourself, not "no".',
  inputSchema: {
    type: 'object',
    properties: {
      question: { type: 'string', description: 'The question, phrased about the text or images.' },
      kind: { type: 'string', enum: ['noul', 'choice', 'score'], description: 'noul (yes/no, the default), choice (one of options) or score (one of levels).' },
      true_if: { type: 'string', description: 'noul: what makes the answer true.' },
      false_if: { type: 'string', description: 'noul: what makes the answer false.' },
      options: {
        description: 'choice: option names, or {name: description}. Order is shuffled before asking.',
        anyOf: [{ type: 'array', items: { type: 'string' } }, { type: 'object', additionalProperties: { type: 'string' } }],
      },
      levels: { type: 'array', items: { type: 'string' }, description: 'score: 2 to 10 levels, lowest first.' },
      text: { type: 'string', description: 'Text to judge.' },
      path: { type: 'string', description: 'File whose text to judge.' },
      images: { type: 'array', items: { type: 'string' }, maxItems: 4, description: 'Image paths (png, jpeg, webp); routes the question to Clef.' },
    },
    required: ['question'],
  },
  async handler(args, ctx = {}) {
    const feature = ctx.feature || 'judge';
    if (typeof args.question !== 'string' || !args.question.trim()) return fail('question is empty');
    const images = [];
    for (const p of args.images || []) {
      const d = dataUrl(p);
      if (!d.ok) return d;
      if (d.mime === 'application/pdf') return fail(`judge takes images, not PDF: ${p}`);
      images.push(d.url);
    }
    let text = '';
    if (args.text || args.path) {
      const src = readSource(args);
      if (!src.ok) return src;
      text = src.text;
    } else if (!images.length) return fail('give text, path or images');
    if (text.length > MAX_TEXT_CHARS) return fail(`text too long: ${text.length} chars, at most ${MAX_TEXT_CHARS}; use find_in first`);

    const kind = args.kind || 'noul';
    const seed = createHash('sha256').update(`${args.question}\n${text}`).digest('hex');
    let q;
    try {
      q = judgeQuestion({ ...args, kind, seed });
    } catch (e) {
      return fail(e.message);
    }
    const questions = { answer: q };
    const state = images.length ? (text ? { text } : 'See the images.') : { text };
    const r = images.length
      ? await clefAsk({ state, questions, images, feature })
      : await jevAsk({ state, questions, feature, timeoutMs: 15000 });
    if (!r.ok) return fail(`judge: ${providerError(r.error)}`);
    const a = r.answers.answer;
    const out = { kind, model: r.model, usd: round(r.usd, 6) };
    if (kind === 'noul') {
      out.p_true = round(a.noul);
      out.answer = a.noul >= 0.5;
      out.unsettled = a.noul > NOUL_LOW && a.noul < NOUL_HIGH;
    } else {
      const probs = Object.entries(a.probabilities || {}).map(([k, v]) => [k, Number(v) || 0]);
      out.probabilities = Object.fromEntries(probs.map(([k, v]) => [k, round(v)]));
      out.confidence = round(a.confidence);
      if (kind === 'choice') out.answer = a.choice;
      else {
        // Score levels come back as indices; name the most likely one and keep the expected value.
        const top = probs.sort((x, y) => y[1] - x[1])[0]?.[0];
        out.answer = top == null ? null : Number(top);
        out.label = a.legend?.[top] ?? args.levels?.[Number(top)] ?? null;
        out.expected = round(a.score);
      }
      out.unsettled = !(Number(a.confidence) >= AUTO_ACCEPT);
    }
    return out;
  },
};
