// Question wording for the MCP tools, adapted from the TypeSafe cookbooks (semantic_find, rerank, citation_check).
import { createHash } from 'node:crypto';

export const WINDOW = 255;
export const FOUND = 0.7;
export const ABSENT = 0.35;
export const AUTO_ACCEPT = 0.8;
export const NOUL_LOW = 0.3;
export const NOUL_HIGH = 0.7;

export const lineId = (i) => `L${String(i).padStart(3, '0')}`;

export function numbered(lines) {
  return lines.map((l, i) => `${lineId(i)}| ${l}`).join('\n');
}

export function findQuestions(query, count) {
  const criteria = {};
  for (let i = 0; i < count; i++) criteria[lineId(i)] = null;
  return {
    where: { type: 'choice', instructions: `Which line of the document contains the answer to: "${query}"?`, criteria },
    exists: {
      type: 'noul',
      instructions: `Does any line of the document address or answer: "${query}"?`,
      criteria: {
        true: 'At least one line of the document states or directly implies the answer',
        false: 'No line of the document addresses this',
      },
    },
  };
}

export const rerankQuestion = {
  match: {
    type: 'noul',
    instructions: 'Is this candidate what the query asks for?',
    criteria: {
      true: 'The candidate states or establishes the specific thing the query asks for.',
      false: 'The candidate is only on a similar topic.',
    },
  },
};

export const citationQuestion = {
  relation: {
    type: 'choice',
    instructions: 'How does the section relate to the claim?',
    criteria: {
      supports: 'The section states the claim or directly implies that it is true',
      contradicts: 'The section states the opposite of the claim or implies it is false',
      says_nothing: 'The section does not address what the claim asserts, either way',
    },
  },
};

export const CITATION_VERDICT = { supports: 'verified', contradicts: 'contradicted', says_nothing: 'unsupported' };

export const SCREEN_ASPECTS = {
  layout: 'The second screenshot places the same blocks in the same arrangement and order as the first.',
  spacing: 'The gaps, padding and margins in the second screenshot match the first.',
  type: 'The fonts, sizes, weights and line heights in the second screenshot match the first.',
  colour: 'The colours of backgrounds, text, borders and buttons in the second screenshot match the first.',
  missing_content: 'The second screenshot lacks text, images or controls that the first one shows.',
  extra_content: 'The second screenshot shows text, images or controls that the first one does not.',
};

// Aspects phrased as defects: for these, true means a difference.
export const DEFECT_ASPECTS = new Set(['missing_content', 'extra_content']);

export function screenQuestions() {
  const q = {
    overall: {
      type: 'score',
      instructions: 'The first image is the reference design and the second is the built page. How closely does the built page match the reference?',
      criteria: [
        'Not at all: a different page.',
        'Loosely: the same page, but most sections differ.',
        'Partly: the structure matches, with several visible differences.',
        'Closely: only small differences in spacing, type or colour.',
        'Exactly: no visible difference.',
      ],
    },
  };
  for (const [name, text] of Object.entries(SCREEN_ASPECTS)) {
    const defect = DEFECT_ASPECTS.has(name);
    q[name] = {
      type: 'noul',
      instructions: `The first image is the reference design and the second is the built page. ${text}`,
      criteria: defect
        ? { true: 'Yes, something is missing or added.', false: 'No, the content is the same.' }
        : { true: 'Yes, they match.', false: 'No, they differ visibly.' },
    };
  }
  return q;
}

// Checked when the caller names no elements; coarse.
export const SCREEN_REGIONS = ['top bar', 'navigation menu', 'page title', 'primary action button', 'badges and status labels', 'main table, list or cards', 'footer'];
export const MAX_ELEMENTS = 16;

export const SHOT_STATE = 'A screenshot of a web page.';

// Asked on one image at a time: presence read off a pair of images was unreliable.
export function presenceQuestions(names) {
  return Object.fromEntries(names.map((name, i) => [`el${i}`, { type: 'noul', instructions: `The screenshot shows "${name}".` }]));
}

export function sameQuestions(names) {
  return Object.fromEntries(
    names.map((name, i) => [`el${i}_same`, { type: 'noul', instructions: `The element "${name}" looks the same on the built page as on the reference design: same text, colour, size and place.` }]),
  );
}

// Deterministic shuffle so replayed requests hash the same.
export function seededShuffle(items, seed) {
  const out = [...items];
  let h = createHash('sha256').update(String(seed)).digest();
  let k = 0;
  for (let i = out.length - 1; i > 0; i--) {
    if (k + 4 > h.length) {
      h = createHash('sha256').update(h).digest();
      k = 0;
    }
    const j = h.readUInt32BE(k) % (i + 1);
    k += 4;
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function judgeQuestion({ kind = 'noul', question, true_if, false_if, options, levels, seed }) {
  if (kind === 'noul') {
    return {
      type: 'noul',
      instructions: question,
      criteria: { true: true_if || 'Yes.', false: false_if || 'No.' },
    };
  }
  if (kind === 'choice') {
    const entries = Array.isArray(options) ? options.map((o) => [String(o), null]) : Object.entries(options || {});
    if (entries.length < 2 || entries.length > 255) throw new Error('choice needs 2 to 255 options');
    return { type: 'choice', instructions: question, criteria: Object.fromEntries(seededShuffle(entries, seed)) };
  }
  if (kind === 'score') {
    if (!Array.isArray(levels) || levels.length < 2 || levels.length > 10) throw new Error('score needs 2 to 10 levels');
    return { type: 'score', instructions: question, criteria: levels.map(String) };
  }
  throw new Error(`unknown kind: ${kind}`);
}
