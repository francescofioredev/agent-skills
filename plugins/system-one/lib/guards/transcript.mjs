import { closeSync, fstatSync, openSync, readSync } from 'node:fs';

// Parsed JSONL entries from the last `maxBytes` of a transcript; read only.
export function readTail(path, maxBytes = 1024 * 1024) {
  if (!path) return [];
  let fd;
  try {
    fd = openSync(path, 'r');
    const size = fstatSync(fd).size;
    const start = Math.max(0, size - maxBytes);
    const buf = Buffer.alloc(size - start);
    readSync(fd, buf, 0, buf.length, start);
    let lines = buf.toString('utf8').split('\n');
    if (start > 0) lines = lines.slice(1);
    const out = [];
    for (const l of lines) {
      if (!l.trim()) continue;
      try {
        out.push(JSON.parse(l));
      } catch {}
    }
    return out;
  } catch {
    return [];
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

export function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter((c) => c && c.type === 'text' && typeof c.text === 'string')
    .map((c) => c.text)
    .join('\n');
}

export function isRealPrompt(e) {
  if (e?.type !== 'user' || e.isMeta || e.isSidechain) return false;
  const c = e.message?.content;
  if (Array.isArray(c) && c.some((x) => x?.type === 'tool_result')) return false;
  const t = textOf(c).trim();
  if (!t) return false;
  return !t.startsWith('<system-reminder>') && !t.startsWith('<command-') && !t.startsWith('<local-command');
}

function lastPromptIndex(entries) {
  for (let i = entries.length - 1; i >= 0; i--) if (isRealPrompt(entries[i])) return i;
  return -1;
}

export function lastUserPrompt(entries) {
  const i = lastPromptIndex(entries);
  return i === -1 ? '' : textOf(entries[i].message.content).trim();
}

export function recentPrompts(entries, n = 5) {
  return entries.filter(isRealPrompt).slice(-n).map((e) => textOf(e.message.content).trim());
}

export function lastAssistantText(entries) {
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (e?.type !== 'assistant') continue;
    const t = textOf(e.message?.content).trim();
    if (t) return t;
  }
  return '';
}

// Tool calls in `entries` paired with their results: [{name, input, result, isError}].
export function toolCalls(entries) {
  const uses = new Map();
  const out = [];
  for (const e of entries) {
    const c = e?.message?.content;
    if (!Array.isArray(c)) continue;
    for (const item of c) {
      if (e.type === 'assistant' && item?.type === 'tool_use') {
        const call = { name: item.name, input: item.input ?? {}, result: null, isError: false };
        uses.set(item.id, call);
        out.push(call);
      } else if (e.type === 'user' && item?.type === 'tool_result') {
        const call = uses.get(item.tool_use_id);
        if (!call) continue;
        call.result = typeof item.content === 'string' ? item.content : textOf(item.content);
        call.isError = Boolean(item.is_error);
      }
    }
  }
  return out;
}

// Tool calls since the last real user prompt.
export function turnToolCalls(entries) {
  const i = lastPromptIndex(entries);
  return toolCalls(i === -1 ? entries : entries.slice(i + 1)).filter((c) => c.result != null);
}

export function editedFiles(calls) {
  const seen = new Set();
  for (const c of calls) {
    if (!['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(c.name) || c.isError) continue;
    const p = c.input.file_path || c.input.notebook_path;
    if (!p) continue;
    seen.delete(p);
    seen.add(p);
  }
  return [...seen];
}

export function failedCommands(calls) {
  return calls
    .filter((c) => c.name === 'Bash' && c.isError && c.input.command)
    .map((c) => ({ command: c.input.command, error: firstErrorLine(c.result) }));
}

function firstErrorLine(text) {
  const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.find((l) => /error|fail|denied|not found|cannot|exit code/i.test(l)) || lines[0] || '';
}

// Latest TodoWrite list, open items only.
export function openTodos(calls) {
  for (let i = calls.length - 1; i >= 0; i--) {
    const c = calls[i];
    if (c.name !== 'TodoWrite' || !Array.isArray(c.input.todos)) continue;
    return c.input.todos.filter((t) => t && t.status !== 'completed').map((t) => String(t.content || ''));
  }
  return [];
}
