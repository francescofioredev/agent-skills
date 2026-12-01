import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { dataDir } from '../lib/config.mjs';
import {
  editedFiles,
  failedCommands,
  lastUserPrompt,
  openTodos,
  readTail,
  recentPrompts,
  toolCalls,
} from '../lib/guards/transcript.mjs';
import { runHook } from '../lib/hook.mjs';
import { ask } from '../lib/providers/jev.mjs';
import { COMPACT } from '../lib/questions/guards.mjs';
import { secretSource } from '../lib/redact.mjs';

const OUTPUT_MAX = 10000;
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function notePath(sid) {
  return join(dataDir(), 'compact', `${String(sid).replace(/[^\w.-]/g, '_')}.json`);
}

// Code gathers the candidates; Jev only says which of the optional ones still matter.
export function candidates(entries) {
  const calls = toolCalls(entries).filter((c) => !secretSource(c.input));
  return {
    todos: openTodos(calls).map((t) => clip(t, 200)),
    optional: [
      ...editedFiles(calls).slice(-15).map((f) => ({ kind: 'file', text: f })),
      ...failedCommands(calls).slice(-5).map((c) => ({ kind: 'failed', text: clip(`${clip(c.command, 200)} → ${c.error}`, 300) })),
      ...recentPrompts(entries, 5).map((p) => ({ kind: 'request', text: clip(p, 300) })),
    ].slice(-COMPACT.MAX_ITEMS),
  };
}

export function renderNote(todos, items) {
  const section = (title, lines) => (lines.length ? [title, ...lines.map((l) => `- ${l}`)] : []);
  const pick = (kind) => items.filter((i) => i.kind === kind).map((i) => i.text);
  const lines = [
    'State saved before compaction (system-one):',
    ...section('Open tasks:', todos),
    ...section('Files edited:', pick('file')),
    ...section('Failed commands:', pick('failed')),
    ...section('Recent requests:', pick('request')),
  ];
  return lines.length > 1 ? clip(lines.join('\n'), COMPACT.NOTE_CHARS) : '';
}

async function preCompact(input, ctx, askFn) {
  const sid = input.session_id ?? ctx.sessionId;
  const entries = readTail(input.transcript_path, 2 * 1024 * 1024);
  const { todos, optional } = candidates(entries);
  let kept = optional;
  let jev_error;
  if (optional.length) {
    const questions = Object.fromEntries(optional.map((it, i) => [`item_${i}`, COMPACT.item(it.text)]));
    const r = await askFn({
      state: { current_request: clip(lastUserPrompt(entries), 2000), open_tasks: todos },
      questions,
      feature: 'compact',
      sessionId: sid,
      timeoutMs: COMPACT.TIMEOUT_MS,
    });
    // Without Jev every candidate is kept: the note is still built by code.
    if (r?.ok) kept = optional.filter((_, i) => Number(r.answers[`item_${i}`]?.noul) >= COMPACT.KEEP_AT);
    else jev_error = String(r?.error || 'jev failed');
  }
  const note = renderNote(todos, kept);
  if (note && sid) {
    try {
      mkdirSync(join(dataDir(), 'compact'), { recursive: true });
      writeFileSync(notePath(sid), JSON.stringify({ ts: Date.now(), note }));
    } catch {}
  }
  const would = {
    action: 'guide',
    todos: todos.length,
    candidates: optional.length,
    kept: kept.length,
    note_chars: note.length,
    ...(jev_error ? { jev_error } : {}),
  };
  const output = clip(note ? `${COMPACT.INSTRUCTIONS}\n\n${note}` : COMPACT.INSTRUCTIONS, OUTPUT_MAX);
  return { action: 'guide', would, output };
}

function sessionStart(input, ctx) {
  if (input.source !== 'compact') return { action: 'none' };
  const sid = input.session_id ?? ctx.sessionId;
  let saved;
  try {
    saved = JSON.parse(readFileSync(notePath(sid), 'utf8'));
  } catch {
    return { action: 'none', would: { action: 'none', skip: 'no_note' } };
  }
  if (!saved?.note || Date.now() - Number(saved.ts) > COMPACT.NOTE_MAX_AGE_MS) {
    return { action: 'none', would: { action: 'none', skip: 'stale_note' } };
  }
  return {
    action: 'inject',
    would: { action: 'inject', note_chars: saved.note.length },
    output: { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: saved.note } },
  };
}

export async function handler(input, ctx, { ask: askFn = ask } = {}) {
  if (input?.hook_event_name === 'PreCompact') return preCompact(input, ctx, askFn);
  if (input?.hook_event_name === 'SessionStart') return sessionStart(input, ctx);
  return { action: 'none' };
}

function isMain() {
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
}

if (isMain()) await runHook('compact', handler, { timeoutMs: 4500 });
