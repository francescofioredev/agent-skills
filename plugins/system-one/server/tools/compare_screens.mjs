import { ask } from '../../lib/providers/clef.mjs';
import { AUTO_ACCEPT, DEFECT_ASPECTS, NOUL_HIGH, NOUL_LOW, SCREEN_ASPECTS, screenQuestions } from '../../lib/questions/tools.mjs';
import { dataUrl, fail, providerError, round } from './_shared/io.mjs';

const LEVELS = ['not at all', 'loosely', 'partly', 'closely', 'exactly'];

export default {
  name: 'compare_screens',
  description:
    'Compare a reference design screenshot with a built page screenshot using Clef. Returns an overall match level and, per aspect (layout, spacing, type, colour, missing content, extra content), whether they differ. A first pass to point your own look, not a sign-off.',
  inputSchema: {
    type: 'object',
    properties: {
      reference: { type: 'string', description: 'Reference screenshot path (png, jpeg, webp).' },
      built: { type: 'string', description: 'Built page screenshot path, same viewport.' },
    },
    required: ['reference', 'built'],
  },
  async handler(args, ctx = {}) {
    const imgs = [];
    for (const p of [args.reference, args.built]) {
      if (typeof p !== 'string' || !p) return fail('give reference and built image paths');
      const d = dataUrl(p);
      if (!d.ok) return d;
      if (d.mime === 'application/pdf') return fail(`compare_screens takes images, not PDF: ${p}`);
      imgs.push(d.url);
    }
    const r = await ask({
      state: 'Image 1 is the reference design. Image 2 is the built page at the same viewport.',
      questions: screenQuestions(),
      images: imgs,
      feature: ctx.feature || 'compare_screens',
      timeoutMs: 20000,
    });
    if (!r.ok) return fail(`compare_screens: ${providerError(r.error)}`);
    const o = r.answers.overall;
    const probs = Object.entries(o.probabilities || {}).map(([k, v]) => [Number(k), Number(v) || 0]);
    const top = probs.sort((a, b) => b[1] - a[1])[0]?.[0];
    const aspects = {};
    const differ = [];
    for (const name of Object.keys(SCREEN_ASPECTS)) {
      const p = Number(r.answers[name]?.noul) || 0;
      // Defect aspects ask "is something missing/added", so true means a difference.
      const pDiffer = DEFECT_ASPECTS.has(name) ? p : 1 - p;
      const unsettled = p > NOUL_LOW && p < NOUL_HIGH;
      aspects[name] = { p_differ: round(pDiffer), differs: unsettled ? null : pDiffer >= 0.5, unsettled };
      if (!unsettled && pDiffer >= 0.5) differ.push(name);
    }
    return {
      overall: { level: top ?? null, label: LEVELS[top] ?? null, expected: round(o.score), confidence: round(o.confidence), unsettled: !(Number(o.confidence) >= AUTO_ACCEPT) },
      aspects,
      differ,
      model: r.model,
      usd: round(r.usd, 6),
    };
  },
};
