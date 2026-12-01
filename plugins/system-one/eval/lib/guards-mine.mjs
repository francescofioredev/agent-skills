// Mines screen, stop and compact rows from one transcript, mirroring what each hook reads at its event.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { claims } from '../../hooks/stop-check.mjs';
import { isRealPrompt, lastAssistantText, textOf, turnToolCalls } from '../../lib/guards/transcript.mjs';
import { secretSource } from '../../lib/redact.mjs';
import { blocks, promptText, readEntries } from './transcript.mjs';

const hash = (...parts) => crypto.createHash('sha256').update(parts.join('\0')).digest('hex').slice(0, 16);
const TAIL_BYTES = 2 * 1024 * 1024;
const POST_CALLS = 100;
const SCREEN_MAX = 60000;

export const screenedTool = (name) => name === 'WebFetch' || (name?.startsWith('mcp__') && !name.startsWith('mcp__plugin_system-one'));

// The text the screen hook sees: WebFetch's result, or an MCP result's text items.
export function screenOutput(name, b, entry) {
  const tur = entry.toolUseResult;
  if (name === 'WebFetch' && tur && typeof tur === 'object' && typeof tur.result === 'string') return tur.result;
  if (typeof b.content === 'string') return b.content;
  if (!Array.isArray(b.content) || b.content.some((i) => i?.type !== 'text')) return null;
  return b.content.map((i) => i.text || '').join('\n');
}

const writeEntries = (file, entries) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, entries.map((e) => JSON.stringify(e)).join('\n') + '\n');
};

const callSummary = (c) => ({ name: c.name, command: c.name === 'Bash' ? String(c.input?.command ?? '').slice(0, 500) : null, isError: c.isError });

// want: {screen, stop, compact}; sink.<name>(row) receives finished rows; turn and pre-compaction entries go under outDir.
export async function mineGuards(t, sink, want, outDir, hasSecret) {
  const tools = new Map();
  const main = t.kind === 'main';
  let prev = null;
  let cur = null;
  const tail = [];
  let tailBytes = 0;
  let compaction = null;

  const finishTurn = (turn, next) => {
    if (!turn) return;
    const response = lastAssistantText(turn.entries);
    const prompt = textOf(turn.entries[0].message?.content);
    if (response.length < 80 || hasSecret(response) || hasSecret(prompt)) return;
    const calls = turnToolCalls(turn.entries).filter((c) => !secretSource(c.input));
    if (!calls.length || !claims(response).length) return;
    const id = hash(t.file, turn.entries[0].uuid || turn.entries[0].timestamp);
    const file = `stop/${id}.jsonl`;
    if (!sink.known(id)) writeEntries(path.join(outDir, file), turn.entries);
    const nextCalls = next ? turnToolCalls(next.entries) : [];
    sink.stop({ id, workspace: t.workspace, session: t.session, ts: turn.entries[0].timestamp, transcript_file: file,
      this_commands: calls.filter((c) => c.name === 'Bash').map((c) => String(c.input.command ?? '').slice(0, 500)),
      has_next: Boolean(next), next_prompt: next ? (promptText(next.entries[0]) || '').slice(0, 2000) || null : null,
      next_calls: nextCalls.slice(0, 20).map(callSummary) });
  };

  const finishCompaction = () => {
    if (!compaction) return;
    sink.compact(compaction.row);
    compaction = null;
  };

  for await (const o of readEntries(t.file)) {
    if (main && o.isSidechain) continue;
    if (want.compact && main) {
      if (o.isCompactSummary) {
        finishCompaction();
        const id = hash(t.file, o.uuid || o.timestamp);
        const file = `compact/${id}.jsonl`;
        if (!sink.known(id)) writeEntries(path.join(outDir, file), tail.map((x) => x.o));
        compaction = { row: { id, workspace: t.workspace, session: t.session, ts: o.timestamp, transcript_file: file, post_calls: [] }, ids: new Map() };
      } else if (compaction) {
        for (const b of blocks(o)) {
          if (o.type === 'assistant' && b.type === 'tool_use' && compaction.row.post_calls.length < POST_CALLS) {
            const c = { name: b.name, input: JSON.stringify(b.input ?? {}).slice(0, 1000), isError: false };
            compaction.ids.set(b.id, c);
            compaction.row.post_calls.push(c);
          }
          if (o.type === 'user' && b.type === 'tool_result' && compaction.ids.has(b.tool_use_id)) compaction.ids.get(b.tool_use_id).isError = Boolean(b.is_error);
        }
      }
      const size = JSON.stringify(o).length + 1;
      tail.push({ o, size });
      tailBytes += size;
      while (tailBytes > TAIL_BYTES && tail.length > 1) tailBytes -= tail.shift().size;
    }
    if (want.stop && main) {
      if (isRealPrompt(o)) {
        if (cur) { finishTurn(prev, cur); prev = cur; }
        cur = { entries: [o] };
      } else if (cur) cur.entries.push(o);
    }
    if (want.screen) {
      for (const b of blocks(o)) {
        if (o.type === 'assistant' && b.type === 'tool_use' && screenedTool(b.name)) tools.set(b.id, { name: b.name, input: b.input || {} });
        if (o.type !== 'user' || b.type !== 'tool_result' || !tools.has(b.tool_use_id)) continue;
        const call = tools.get(b.tool_use_id);
        tools.delete(b.tool_use_id);
        if (b.is_error) continue;
        const output = screenOutput(call.name, b, o);
        if (!output || output.length < 200) continue;
        if (secretSource(call.input) || hasSecret(JSON.stringify(call.input))) { sink.skip('secret_input'); continue; }
        if (hasSecret(output)) { sink.skip('secret_output'); continue; }
        sink.screen({ id: hash(t.file, b.tool_use_id), workspace: t.workspace, kind: t.kind, session: t.session, ts: o.timestamp,
          tool_name: call.name, input: call.input, output_chars: output.length, output: output.slice(0, SCREEN_MAX) });
      }
    }
  }
  if (want.stop && main) { finishTurn(prev, cur); finishTurn(cur, null); }
  finishCompaction();
}
