#!/usr/bin/env node
// Mines router and trimmer datasets from local Claude Code transcripts (read only).
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { blocks, listTranscripts, mcpServer, promptText, readEntries, resultText } from './lib/transcript.mjs';

export const EVAL_DIR = path.join(os.homedir(), '.local', 'share', 'system-one', 'eval');
export const MIN_CHARS = 8000;
const SECRET_INPUT = /\.env\b|\.config\/|security find-|\.pem\b|\.key\b|credentials|keychain/i;
const SECRET_TEXT = /-----BEGIN [A-Z ]*PRIVATE KEY|\bsk-[A-Za-z0-9_-]{20,}|\bghp_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}|\bAKIA[0-9A-Z]{16}\b|\bxox[bp]-[A-Za-z0-9-]{10,}|(api[_-]?key|secret|password|passwd|token)["']?\s*[:=]\s*["']?[A-Za-z0-9_\-+/]{16,}/i;

const hash = (...parts) => crypto.createHash('sha256').update(parts.join('\0')).digest('hex').slice(0, 16);
export const hasSecret = (s) => SECRET_TEXT.test(s);

// Silver label: output lines whose distinctive tokens, or whole text, reappear in what the agent did next.
export function referencedLines(output, nextText) {
  const lines = output.split('\n');
  const tokenRe = /[A-Za-z0-9_./:@#-]{6,}/g;
  const lineTokens = lines.map((l) => new Set(l.match(tokenRe) || []));
  const df = new Map();
  for (const set of lineTokens) for (const t of set) df.set(t, (df.get(t) || 0) + 1);
  const maxDf = Math.max(3, Math.floor(lines.length * 0.05));
  const distinctive = (t) => df.get(t) <= maxDf && (/[0-9/._-]/.test(t) || t.length >= 10);
  const out = [];
  lines.forEach((l, i) => {
    const trimmed = l.trim();
    if (!trimmed) return;
    if (trimmed.length >= 16 && nextText.includes(trimmed)) return out.push(i + 1);
    for (const t of lineTokens[i]) if (distinctive(t) && nextText.includes(t)) return out.push(i + 1);
  });
  return out;
}

function fullOutput(b, entry) {
  const text = resultText(b);
  const m = /<persisted-output>[\s\S]*?saved to: (\S+\.txt)/.exec(text.slice(0, 2000));
  if (m && fs.existsSync(m[1])) return { output: fs.readFileSync(m[1], 'utf8'), persisted: 'file' };
  const tur = entry.toolUseResult;
  if (tur && typeof tur === 'object' && typeof tur.stdout === 'string') {
    const joined = [tur.stdout, tur.stderr].filter(Boolean).join('\n');
    if (joined.length >= text.length) return { output: joined, persisted: m ? 'tool-use-result' : null };
  }
  return { output: text, persisted: m ? 'preview' : null };
}

export async function mineFile(t, sink) {
  const tools = new Map();
  let route = null;
  let pending = [];
  let pendingSeen = false;
  const flushRoute = () => { if (route) sink.router(route); route = null; };
  const flushTrim = () => { for (const p of pending) sink.trimmer(p); pending = []; pendingSeen = false; };

  for await (const o of readEntries(t.file)) {
    if (t.kind === 'main' && o.isSidechain) continue;
    if (o.type === 'assistant') {
      for (const b of blocks(o)) {
        if (b.type === 'tool_use') {
          tools.set(b.id, { name: b.name, input: b.input || {} });
          if (route && b.name === 'Skill' && b.input?.skill) route.used.push(String(b.input.skill));
          if (route && b.name?.startsWith('mcp__')) route.used.push(b.name);
        }
        if (!pending.length) continue;
        pendingSeen = true;
        for (const p of pending) {
          if (b.type === 'text' && b.text) p.next.assistant_text += (p.next.assistant_text ? '\n' : '') + b.text;
          if (b.type === 'tool_use') p.next.tool_calls.push({ name: b.name, input: JSON.stringify(b.input || {}).slice(0, 4000) });
        }
      }
      continue;
    }
    const results = blocks(o).filter((b) => b.type === 'tool_result');
    if (pending.length && (pendingSeen || !results.length)) flushTrim();
    if (results.length) {
      for (const b of results) {
        const call = tools.get(b.tool_use_id);
        if (!call || !(call.name === 'Bash' || call.name.startsWith('mcp__'))) continue;
        const inputJson = JSON.stringify(call.input);
        if (SECRET_INPUT.test(inputJson)) { sink.skip('secret_input'); continue; }
        const { output, persisted } = fullOutput(b, o);
        if (output.length <= MIN_CHARS) continue;
        if (hasSecret(output)) { sink.skip('secret_output'); continue; }
        pending.push({ id: hash(t.file, b.tool_use_id), workspace: t.workspace, cwd: t.cwd, kind: t.kind, session: t.session, ts: o.timestamp,
          tool_name: call.name, input: call.input, output_chars: output.length, persisted, output, next: { assistant_text: '', tool_calls: [] } });
      }
      continue;
    }
    const text = promptText(o);
    if (!text) continue;
    flushRoute();
    if (hasSecret(text)) { sink.skip('secret_prompt'); continue; }
    route = { id: hash(t.file, o.uuid || o.timestamp), workspace: t.workspace, cwd: o.cwd || t.cwd, kind: t.kind, session: t.session,
      ts: o.timestamp, prompt: text.slice(0, 20000), used: [] };
  }
  flushTrim();
  flushRoute();
}

export function finishRoute(r) {
  const names = [...new Set(r.used)];
  const mcp_tools = names.filter((n) => n.startsWith('mcp__'));
  const used = { skills: names.filter((n) => !n.startsWith('mcp__')), mcp_tools, mcp_servers: [...new Set(mcp_tools.map(mcpServer))] };
  return { ...r, used };
}

export function finishTrim(p, outDir) {
  const { output, ...row } = p;
  fs.writeFileSync(path.join(outDir, 'outputs', `${p.id}.txt`), output);
  const nextText = [p.next.assistant_text, ...p.next.tool_calls.map((c) => c.input)].join('\n');
  return { ...row, output_file: `outputs/${p.id}.txt`, lines: output.split('\n').length, referenced_lines: referencedLines(output, nextText) };
}

async function main(argv) {
  const workspaces = [];
  let out = EVAL_DIR;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--workspace') workspaces.push(argv[++i]);
    else if (argv[i] === '--out') out = argv[++i];
  }
  if (!workspaces.length) {
    console.error('usage: mine.mjs --workspace <cwd> [--workspace <cwd> ...] [--out <dir>]');
    process.exit(2);
  }
  fs.mkdirSync(path.join(out, 'outputs'), { recursive: true });
  // Append-only by id: transcripts get cleaned up, so a re-run must never drop rows mined earlier.
  const known = new Set();
  for (const f of ['router.jsonl', 'trimmer.jsonl']) {
    const file = path.join(out, f);
    if (fs.existsSync(file)) for (const l of fs.readFileSync(file, 'utf8').split('\n')) if (l) known.add(JSON.parse(l).id);
  }
  const routerOut = fs.createWriteStream(path.join(out, 'router.jsonl'), { flags: 'a' });
  const trimOut = fs.createWriteStream(path.join(out, 'trimmer.jsonl'), { flags: 'a' });
  const stats = {};
  const files = listTranscripts(workspaces);
  for (const t of files) {
    const s = (stats[t.workspace] ??= { files: 0, prompts: 0, prompts_with_use: 0, trims: 0, trims_referenced: 0, skipped: {} });
    s.files++;
    const sink = {
      router: (r) => {
        if (known.has(r.id)) return;
        const row = finishRoute(r);
        s.prompts++;
        if (row.used.skills.length || row.used.mcp_tools.length) s.prompts_with_use++;
        routerOut.write(JSON.stringify(row) + '\n');
      },
      trimmer: (p) => {
        if (known.has(p.id)) return;
        const row = finishTrim(p, out);
        s.trims++;
        if (row.referenced_lines.length) s.trims_referenced++;
        trimOut.write(JSON.stringify(row) + '\n');
      },
      skip: (why) => { s.skipped[why] = (s.skipped[why] || 0) + 1; },
    };
    try { await mineFile(t, sink); } catch (e) { s.skipped.error = (s.skipped.error || 0) + 1; console.error(`skip ${t.file}: ${e.message}`); }
  }
  await Promise.all([new Promise((r) => routerOut.end(r)), new Promise((r) => trimOut.end(r))]);
  const summary = { mined_at: new Date().toISOString(), added: stats };
  fs.appendFileSync(path.join(out, 'stats.jsonl'), JSON.stringify(summary) + '\n');
  console.log(JSON.stringify(summary, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main(process.argv.slice(2));
