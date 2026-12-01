// Builds the replay fixtures for the guard hooks: `node test/guards/make-fixtures.mjs`.
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CASES } from '../fixtures/guards/cases.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const FIXTURES = join(here, '..', 'fixtures', 'guards');

export function writeTranscript(dir, name, entries = []) {
  const path = join(dir, `${name}.jsonl`);
  writeFileSync(path, entries.map((e) => JSON.stringify(e)).join('\n') + '\n');
  return path;
}

// Runs each case in process with a recording `ask`; returns [{name, hash, request, response, status}].
export async function collect() {
  const work = mkdtempSync(join(tmpdir(), 'guards-fx-'));
  process.env.SYSTEM_ONE_DATA = join(work, 'data');
  delete process.env.CLAUDE_PLUGIN_DATA;
  const { MODEL } = await import('../../lib/providers/jev.mjs');
  const { requestHash } = await import('../../lib/transport.mjs');
  const { redactDeep } = await import('../../lib/redact.mjs');
  const postTool = await import('../../hooks/post-tool.mjs');
  const stop = await import('../../hooks/stop-check.mjs');
  const compact = await import('../../hooks/compact.mjs');

  const out = [];
  for (const [name, c] of Object.entries(CASES)) {
    const record = async ({ state, questions }) => {
      const request = { model: MODEL, state: redactDeep(state).value, questions };
      const answers = Object.fromEntries(
        Object.keys(questions).map((q) => [q, { type: 'noul', noul: c.answer(q, state, questions) }]),
      );
      const status = c.status ?? 200;
      const response =
        status >= 300
          ? { error: { type: 'server_error', message: 'synthetic failure' } }
          : { model: MODEL, answers, usage: { input_tokens: 100, output_tokens: 10 } };
      out.push({ name, hash: requestHash(request), request, response, status });
      return status >= 300 ? { ok: false, error: 'synthetic' } : { ok: true, answers };
    };
    const input = { ...c.payload, transcript_path: writeTranscript(work, name, c.transcript) };
    const ctx = { live: false, sessionId: input.session_id, log() {} };
    if (c.hook === 'post-tool') {
      const o = postTool.outputOf(input.tool_name, input.tool_response);
      await postTool.screen({ tool_name: input.tool_name, tool_input: input.tool_input, output: o.text, sessionId: ctx.sessionId, ask: record });
    } else if (c.hook === 'stop') {
      await stop.handler(input, ctx, { ask: record });
    } else {
      await compact.handler(input, ctx, { ask: record });
    }
  }
  return out;
}

function isMain() {
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
}

if (isMain()) {
  mkdirSync(FIXTURES, { recursive: true });
  const all = await collect();
  for (const f of all) {
    writeFileSync(join(FIXTURES, `${f.hash}.json`), JSON.stringify({ request: f.request, response: f.response, status: f.status }, null, 2) + '\n');
  }
  console.log(`${all.length} fixtures for ${new Set(all.map((f) => f.name)).size} cases`);
}
