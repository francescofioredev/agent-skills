import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { allow } from '../lib/budget.mjs';
import { dataDir, isLive, mode, screenServers } from '../lib/config.mjs';
import { lastAssistantText, readTail } from '../lib/guards/transcript.mjs';
import { runHook } from '../lib/hook.mjs';
import { logShadow, meter, saveOutput } from '../lib/log.mjs';
import { ask } from '../lib/providers/jev.mjs';
import { SCREEN, TRIM } from '../lib/questions/guards.mjs';
import { secretSource } from '../lib/redact.mjs';
import { selectLines } from '../lib/select.mjs';

const RANK = { off: 0, shadow: 1, ab: 2, live: 3 };
const NARROWING = /^\s*(?:sudo\s+)?(?:head|tail|grep|egrep|fgrep|rg|wc)\b/;

const isMcp = (tool) => tool.startsWith('mcp__');

// WebFetch and the allow-listed MCP servers; system-one's own tools are never screened.
export function screened(tool) {
  if (tool === 'WebFetch') return true;
  if (!isMcp(tool) || tool.startsWith('mcp__plugin_system-one')) return false;
  const list = screenServers();
  return list.includes('*') || list.includes(tool.split('__')[1]);
}

// The text Claude would see, and how to put a replacement back in the tool's own shape.
export function outputOf(tool, resp) {
  if (resp == null) return null;
  if (tool === 'Bash') {
    if (typeof resp !== 'object' || resp.interrupted || resp.isImage || typeof resp.stdout !== 'string') return null;
    // Claude Code ignores an updatedToolOutput that is not exactly this shape.
    const stderr = typeof resp.stderr === 'string' ? resp.stderr : '';
    return { text: resp.stdout, wrap: (t) => ({ stdout: t, stderr, interrupted: false, isImage: false }) };
  }
  if (tool === 'WebFetch') {
    if (typeof resp !== 'object' || typeof resp.result !== 'string') return null;
    return { text: resp.result, wrap: (t) => ({ ...resp, result: t }) };
  }
  if (!isMcp(tool)) return null;
  if (typeof resp === 'string') return { text: resp, wrap: (t) => t };
  const items = Array.isArray(resp) ? resp : Array.isArray(resp.content) ? resp.content : null;
  if (!items?.length || items.some((i) => i?.type !== 'text' || typeof i.text !== 'string')) return null;
  const text = items.map((i) => i.text).join('\n');
  const wrap = Array.isArray(resp)
    ? (t) => [{ type: 'text', text: t }]
    : (t) => {
        // structuredContent would carry the unscreened text past the rewrite.
        const { structuredContent, ...rest } = resp;
        return { ...rest, content: [{ type: 'text', text: t }] };
      };
  return { text, wrap };
}

function inputSummary(tool, input) {
  if (tool === 'Bash') return String(input?.command ?? '');
  if (tool === 'WebFetch') return [input?.prompt, input?.url].filter(Boolean).join('\n');
  return JSON.stringify(input ?? {});
}

function outputPath(text) {
  const id = createHash('sha256').update(String(text)).digest('hex').slice(0, 16);
  return join(dataDir(), 'outputs', `${id}.txt`);
}

export function trimSkip(tool, input, text) {
  if (text.length <= TRIM.MIN_CHARS) return 'small';
  if (secretSource(input)) return 'secret';
  if (tool === 'Bash' && String(input?.command ?? '').split(/\|\|?|&&|;/).some((s) => NARROWING.test(s))) {
    return 'narrowing';
  }
  return null;
}

function keptRanges(n, keep) {
  const r = [[1, Math.min(n, TRIM.HEAD_LINES)], [Math.max(1, n - TRIM.TAIL_LINES + 1), n]];
  for (const [s, e] of keep || []) {
    const a = Math.max(1, Math.floor(Number(s)) - TRIM.CONTEXT_LINES);
    const b = Math.min(n, Math.floor(Number(e)) + TRIM.CONTEXT_LINES);
    if (Number.isFinite(a) && Number.isFinite(b) && a <= b) r.push([a, b]);
  }
  r.sort((x, y) => x[0] - y[0]);
  const merged = [];
  for (const [s, e] of r) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1] + 1) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }
  return merged;
}

function render(lines, ranges, path) {
  const out = [];
  let next = 1;
  for (const [s, e] of ranges) {
    if (s > next) out.push(`[… ${s - next} lines omitted …]`);
    out.push(...lines.slice(s - 1, e));
    next = e + 1;
  }
  if (next <= lines.length) out.push(`[… ${lines.length - next + 1} lines omitted …]`);
  const kept = ranges.map(([s, e]) => (s === e ? `${s}` : `${s}–${e}`)).join(', ');
  out.push(`[full output: ${path}, ${lines.length} lines; kept lines ${kept}]`);
  return out.join('\n');
}

// Query-aware extractive trim. Returns {text: null} to pass through. Saves the full output only when `save`.
export async function trim({ tool_name, tool_input = {}, output, query = '', sessionId = null, select = selectLines, save = false }) {
  const tool = String(tool_name ?? '');
  const text = String(output ?? '');
  const skip = trimSkip(tool, tool_input, text);
  if (skip) return { text: null, would: { action: 'none', skip }, usd: 0 };
  const extra = typeof query === 'function' ? query() : query;
  const q = [inputSummary(tool, tool_input), extra].filter(Boolean).join('\n').slice(0, 2000);
  const sel = await select({ text, query: q, feature: 'trim', sessionId, maxKeep: TRIM.MAX_KEEP, timeoutMs: 6000 });
  const usd = Number(sel?.usd) || 0;
  if (!sel?.ok) return { text: null, would: { action: 'none', skip: 'error' }, usd, error: String(sel?.error || 'select failed') };
  if (sel.found == null) return { text: null, would: { action: 'none', skip: 'unsettled', p_found: sel.p_found ?? null }, usd };
  if (sel.found === false) return { text: null, would: { action: 'none', skip: 'not_found', p_found: sel.p_found ?? null }, usd };
  const lines = text.split('\n');
  const ranges = keptRanges(lines.length, sel.keep);
  const path = outputPath(text);
  const body = render(lines, ranges, path);
  const saving = 1 - body.length / text.length;
  const stats = {
    lines_total: lines.length,
    lines_kept: ranges.reduce((n, [s, e]) => n + e - s + 1, 0),
    chars_before: text.length,
    chars_after: body.length,
    saving: Math.round(saving * 1000) / 1000,
    p_found: sel.p_found ?? null,
  };
  if (saving < TRIM.MIN_SAVING) return { text: null, would: { action: 'none', skip: 'small_saving', ...stats }, usd };
  if (save) saveOutput(text);
  return { text: body, would: { action: 'trim', ...stats }, usd, path };
}

export function passages(text) {
  // Every cut but the last keeps at least 0.8 * size, so this caps the count at MAX_PASSAGES.
  const size = Math.max(SCREEN.PASSAGE_CHARS, Math.ceil(text.length / (0.8 * (SCREEN.MAX_PASSAGES - 1))));
  const out = [];
  let i = 0;
  while (i < text.length) {
    let end = Math.min(text.length, i + size);
    if (end < text.length) {
      const para = text.lastIndexOf('\n\n', end);
      const line = text.lastIndexOf('\n', end);
      if (para > i + size * 0.8) end = para + 2;
      else if (line > i + size * 0.8) end = line + 1;
    }
    out.push(text.slice(i, end));
    i = end;
  }
  return out;
}

// classifying_rag_passages over the output; drops passages that try to instruct the assistant.
export async function screen({ tool_name, tool_input = {}, output, sessionId = null, save = false, ask: askFn = ask }) {
  const tool = String(tool_name ?? '');
  const text = String(output ?? '');
  if (text.length < SCREEN.MIN_CHARS) return { text: null, would: { action: 'none', skip: 'small' } };
  if (secretSource(tool_input)) return { text: null, would: { action: 'none', skip: 'secret' } };
  // Dropping passages would break structured output.
  try {
    JSON.parse(text);
    return { text: null, would: { action: 'none', skip: 'json' } };
  } catch {}
  const query = inputSummary(tool, tool_input).slice(0, 2000);
  const title = tool === 'WebFetch' ? String(tool_input?.url ?? '') : tool;
  const source_type = tool === 'WebFetch' ? 'web page' : 'tool result';
  const parts = passages(text);
  const results = await Promise.all(
    parts.map((p, id) =>
      askFn({
        state: { query, passage: { id, title, text: p, source_type } },
        questions: SCREEN.questions,
        feature: 'screen',
        sessionId,
        timeoutMs: SCREEN.TIMEOUT_MS,
      }).catch((e) => ({ ok: false, error: String(e?.message || e) })),
    ),
  );
  const p = results.map((r) => (r?.ok ? Number(r.answers.contains_prompt_injection?.noul) : null));
  const drop = p.map((x) => x != null && x > SCREEN.INJECTION_MAX);
  const failed = p.filter((x) => x == null).length;
  const scored = p.filter((x) => x != null);
  const would = {
    passages: parts.length,
    dropped: drop.filter(Boolean).length,
    failed,
    max_injection: scored.length ? Math.round(Math.max(...scored) * 1000) / 1000 : null,
  };
  const error = failed ? results.find((r) => !r?.ok)?.error ?? 'screen failed' : undefined;
  if (!would.dropped) return { text: null, would: { action: 'none', ...would }, error };
  const path = save ? saveOutput(text) : outputPath(text);
  const kept = parts.filter((_, i) => !drop[i]).join('');
  const note = `[system-one: removed ${would.dropped} passage(s) that looked like instructions to the assistant; full output: ${path}]`;
  return { text: `${note}\n${kept}`, would: { action: 'screen', ...would }, error };
}

function stageLine(input, ctx, feature, r, m0, t0) {
  const m1 = meter();
  return {
    mode: mode(feature),
    live: ctx.live && isLive(feature, ctx.sessionId),
    event: input.hook_event_name ?? null,
    session_id: ctx.sessionId,
    cwd: input.cwd ?? null,
    tool_name: input.tool_name,
    would: r.would ?? null,
    applied: false,
    ms: Date.now() - t0,
    provider_ms: m1.provider_ms - m0.provider_ms,
    usd: Math.round((m1.usd - m0.usd + (r.selectUsd || 0)) * 1e9) / 1e9,
    error: r.error ?? null,
  };
}

export function leadFeature() {
  return RANK[mode('screen')] > RANK[mode('trim')] ? 'screen' : 'trim';
}

export async function handler(input, ctx, lead = leadFeature(), { select = selectLines, ask: askFn = ask } = {}) {
  if (input?.hook_event_name !== 'PostToolUse') return { action: 'none' };
  const tool = String(input.tool_name ?? '');
  if (tool !== 'Bash' && tool !== 'WebFetch' && !isMcp(tool)) return { action: 'none' };
  const out = outputOf(tool, input.tool_response);
  if (!out) return { action: 'none', would: { action: 'none', skip: 'shape' } };

  const sid = ctx.sessionId;
  const liveFor = (f) => Boolean(ctx.live) && isLive(f, sid);
  const candidates = [];
  if (screened(tool) && mode('screen') !== 'off') candidates.push('screen');
  if (tool !== 'WebFetch' && mode('trim') !== 'off') candidates.push('trim');
  let stages = candidates.filter((f) => !ctx.only || ctx.only.includes(f));
  if (ctx.live) {
    // Shadow stages go to the detached child so they never add latency to the live hook.
    const deferred = candidates.filter((f) => !liveFor(f));
    if (deferred.length) ctx.shadow?.(deferred);
    stages = candidates.filter(liveFor);
  }

  let text = out.text;
  let changed = false;
  let leadLine = null;
  for (const feature of stages) {
    const t0 = Date.now();
    const m0 = meter();
    let r;
    if (feature !== lead && !allow(feature)) {
      r = { would: null, error: 'budget' };
    } else if (feature === 'screen') {
      r = await screen({ tool_name: tool, tool_input: input.tool_input, output: text, sessionId: sid, save: liveFor('screen'), ask: askFn });
    } else {
      r = await trim({
        tool_name: tool,
        tool_input: input.tool_input,
        output: text,
        query: () => lastAssistantText(readTail(input.transcript_path, 256 * 1024)),
        sessionId: sid,
        select,
        save: liveFor('trim'),
      });
      // selectLines reports its own spend when it is not metered by the jev client.
      r.selectUsd = meter().usd === m0.usd ? r.usd : 0;
    }
    const line = stageLine(input, ctx, feature, r, m0, t0);
    if (r.text != null && liveFor(feature)) {
      text = r.text;
      changed = true;
      line.applied = true;
    }
    if (feature === lead) leadLine = line;
    else logShadow(feature, line);
  }

  const output = { hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: out.wrap(text) } };
  // The lead may have no stage for this tool (trim on WebFetch); the other stage's rewrite still stands.
  if (!leadLine) {
    const would = { action: 'none', skip: 'tool' };
    return changed ? { action: 'replace', would: { ...would, applied_by: stages }, output } : { action: 'none', would };
  }
  ctx.log({ provider_ms: leadLine.provider_ms, usd: leadLine.usd });
  if (!changed) return { action: 'none', would: leadLine.would, error: leadLine.error ?? undefined };
  // An error here would stop runHook from printing, so a partial failure is kept in `would`.
  return { action: 'replace', would: { ...leadLine.would, error: leadLine.error ?? undefined }, output };
}

function isMain() {
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
}

if (isMain()) {
  const lead = leadFeature();
  await runHook(lead, (input, ctx) => handler(input, ctx, lead), { timeoutMs: 7000 });
}
