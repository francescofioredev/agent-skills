// Request inputs shared by the recorder and the replay tests; changing them changes the fixture hash.
export const jevInput = {
  state: {
    command: 'npm test',
    output: [
      '> app@1.0.0 test',
      '> node --test',
      'ok 1 - parses config',
      'not ok 2 - writes the cache',
      '  error: ENOENT: no such file or directory, open .cache/index.json',
      '# tests 2',
      '# pass 1',
      '# fail 1',
    ].join('\n'),
  },
  questions: {
    failed: {
      type: 'noul',
      instructions: 'The command failed.',
      criteria: { true: 'At least one test or step failed.', false: 'Everything passed.' },
    },
    cause: {
      type: 'choice',
      instructions: 'What kind of failure is this?',
      criteria: {
        missing_file: 'A file or directory the code expected does not exist.',
        assertion: 'A test assertion compared two values and they differed.',
        syntax: 'The code did not parse or compile.',
        none: 'Nothing failed.',
      },
    },
    severity: {
      type: 'score',
      instructions: 'How much of the output does a reader need to fix the failure?',
      criteria: ['Almost none of it.', 'A few lines.', 'About half.', 'Most of it.', 'All of it.'],
    },
  },
};

export const clefInput = {
  model: 'clef-flash',
  state: { prompt: 'Fix the failing cache test in the app repo.' },
  questions: {
    coding: {
      type: 'noul',
      instructions: 'The prompt asks for a code change.',
      criteria: { true: 'It asks to change code.', false: 'It asks for something else.' },
    },
  },
};

export const clairicInput = {
  model: 'clairic-flash',
  state: 'Invoice 2026-114 from Acme Srl, total EUR 1,220.00, due 2026-12-31.',
  fields: {
    total: { type: 'number', instructions: 'The invoice total.', unit: 'EUR' },
    due: { type: 'date', instructions: 'The due date.' },
  },
};
