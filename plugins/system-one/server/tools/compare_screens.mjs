import { ask } from '../../lib/providers/clef.mjs';
import { AUTO_ACCEPT, DEFECT_ASPECTS, MAX_ELEMENTS, NOUL_HIGH, NOUL_LOW, SCREEN_ASPECTS, SCREEN_REGIONS, SHOT_STATE, presenceQuestions, sameQuestions, screenQuestions } from '../../lib/questions/tools.mjs';
import { dataUrl, fail, providerError, round } from './_shared/io.mjs';

const LEVELS = ['not at all', 'loosely', 'partly', 'closely', 'exactly'];
const settle = (p) => (p >= NOUL_HIGH ? true : p <= NOUL_LOW ? false : null);

export default {
  name: 'compare_screens',
  description:
    'Compare a reference design screenshot with a built page screenshot using Clef. Returns an overall match level, per aspect (layout, spacing, type, colour, missing content, extra content) whether they differ, and per element whether it is present and looks the same, with short missing and different lists. Name the elements to check (e.g. "badge Sample data", "button New demo"); without them a few generic page regions are checked. Two or three Clef calls in parallel. A first pass to point your own look, not a sign-off.',
  inputSchema: {
    type: 'object',
    properties: {
      reference: { type: 'string', description: 'Reference screenshot path (png, jpeg, webp).' },
      built: { type: 'string', description: 'Built page screenshot path, same viewport.' },
      elements: {
        type: 'array',
        items: { type: 'string' },
        maxItems: MAX_ELEMENTS,
        description: `Optional. Up to ${MAX_ELEMENTS} reference elements to check, each as role plus visible text. Omit to check generic page regions; pass [] to skip the element pass.`,
      },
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
    let names = SCREEN_REGIONS;
    if (args.elements !== undefined) {
      if (!Array.isArray(args.elements) || !args.elements.every((e) => typeof e === 'string')) return fail('elements must be a list of strings');
      names = [...new Set(args.elements.map((e) => e.trim()).filter(Boolean))];
      if (names.length > MAX_ELEMENTS) return fail(`give at most ${MAX_ELEMENTS} elements`);
    }
    const feature = ctx.feature || 'compare_screens';
    const shot = (img) => ask({ state: SHOT_STATE, questions: presenceQuestions(names), images: [img], feature, timeoutMs: 20000 });
    const regions = args.elements === undefined;
    const [r, onBuilt, onRef] = await Promise.all([
      ask({
        state: 'Image 1 is the reference design. Image 2 is the built page at the same viewport.',
        questions: { ...screenQuestions(), ...sameQuestions(names) },
        images: imgs,
        feature,
        timeoutMs: 20000,
      }),
      names.length ? shot(imgs[1]) : null,
      // Caller-named elements are taken as on the reference; generic regions are checked there first.
      names.length && regions ? shot(imgs[0]) : null,
    ]);
    for (const x of [r, onBuilt, onRef]) if (x && !x.ok) return fail(`compare_screens: ${providerError(x.error)}`);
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
    const noul = (res, key) => Number(res?.answers?.[key]?.noul) || 0;
    const notOnReference = onRef ? names.filter((_, i) => settle(noul(onRef, `el${i}`)) === false) : [];
    const elements = names.flatMap((name, i) => {
      if (notOnReference.includes(name)) return [];
      const pPresent = noul(onBuilt, `el${i}`);
      const pSame = noul(r, `el${i}_same`);
      const present = settle(pPresent);
      const same = present === false ? null : settle(pSame);
      return [{ name, present, differs: same === null ? null : !same, p: { present: round(pPresent), same: round(pSame) } }];
    });
    const usd = [r, onBuilt, onRef].reduce((s, x) => s + (Number(x?.usd) || 0), 0);
    return {
      overall: { level: top ?? null, label: LEVELS[top] ?? null, expected: round(o.score), confidence: round(o.confidence), unsettled: !(Number(o.confidence) >= AUTO_ACCEPT) },
      aspects,
      differ,
      elements,
      missing: elements.filter((e) => e.present === false).map((e) => e.name),
      different: elements.filter((e) => e.differs === true).map((e) => e.name),
      unsure: elements.filter((e) => e.present === null || (e.present === true && e.differs === null)).map((e) => e.name),
      ...(onRef ? { not_on_reference: notOnReference } : {}),
      model: r.model,
      calls: [r, onBuilt, onRef].filter(Boolean).length,
      usd: round(usd, 6),
    };
  },
};
