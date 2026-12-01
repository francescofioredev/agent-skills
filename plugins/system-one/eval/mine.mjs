#!/usr/bin/env node
// Mines router, trimmer and guard datasets from local Claude Code transcripts (read only).
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { mineGuards } from './lib/guards-mine.mjs';
import { blocks, listTranscripts, mcpServer, projectRoots, promptText, readEntries, resultText } from './lib/transcript.mjs';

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
  let lastText = '';
  const flushRoute = () => { if (route) sink.router(route); route = null; };
  const flushTrim = () => { for (const p of pending) sink.trimmer(p); pending = []; pendingSeen = false; };

  for await (const o of readEntries(t.file)) {
    if (t.kind === 'main' && o.isSidechain) continue;
    if (o.type === 'assistant') {
      for (const b of blocks(o)) {
        if (b.type === 'text' && b.text?.trim()) lastText = b.text.trim();
        if (b.type === 'tool_use') {
          tools.set(b.id, { name: b.name, input: b.input || {}, lastText });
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
          tool_name: call.name, input: call.input, output_chars: output.length, persisted, output,
          last_assistant_text: call.lastText.slice(0, 2000), next: { assistant_text: '', tool_calls: [] } });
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

// Never rewrites an existing outputs/<id>.txt: earlier datasets point at it.
export function finishTrim(p, outDir) {
  const { output, ...row } = p;
  const file = path.join(outDir, 'outputs', `${p.id}.txt`);
  if (!fs.existsSync(file)) fs.writeFileSync(file, output);
  const nextText = [p.next.assistant_text, ...p.next.tool_calls.map((c) => c.input)].join('\n');
  return { ...row, output_file: `outputs/${p.id}.txt`, lines: output.split('\n').length, referenced_lines: referencedLines(output, nextText) };
}

export const DATASETS = { router: 'router.jsonl', trim: 'trimmer.jsonl', 'trim-v2': 'trimmer-v2.jsonl', screen: 'screen.jsonl', stop: 'stop.jsonl', compact: 'compact.jsonl' };

async function main(argv) {
  const workspaces = [];
  const roots = [];
  let out = EVAL_DIR;
  let datasets = ['router', 'trim'];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--workspace') workspaces.push(argv[++i]);
    else if (argv[i] === '--out') out = argv[++i];
    else if (argv[i] === '--projects-root') roots.push(argv[++i]);
    else if (argv[i] === '--datasets') datasets = argv[++i].split(',').map((d) => d.trim()).filter(Boolean);
  }
  const unknown = datasets.filter((d) => !DATASETS[d]);
  if (!workspaces.length || unknown.length) {
    console.error(`usage: mine.mjs --workspace <cwd> [--workspace <cwd> ...] [--out <dir>] [--projects-root <dir> ...] [--datasets ${Object.keys(DATASETS).join(',')}]`);
    process.exit(2);
  }
  fs.mkdirSync(path.join(out, 'outputs'), { recursive: true });
  // Append-only by id: transcripts get cleaned up, so a re-run must never drop rows mined earlier.
  const known = {};
  const streams = {};
  for (const d of datasets) {
    const file = path.join(out, DATASETS[d]);
    known[d] = new Set();
    if (fs.existsSync(file)) for (const l of fs.readFileSync(file, 'utf8').split('\n')) if (l) known[d].add(JSON.parse(l).id);
    streams[d] = fs.createWriteStream(file, { flags: 'a' });
  }
  const want = Object.fromEntries(datasets.map((d) => [d, true]));
  const stats = {};
  const files = listTranscripts(workspaces, projectRoots(roots));
  for (const t of files) {
    const s = (stats[t.workspace] ??= { files: 0, skipped: {} });
    s.files++;
    const count = (k) => { s[k] = (s[k] || 0) + 1; };
    const emit = (d, row) => { known[d].add(row.id); streams[d].write(JSON.stringify(row) + '\n'); count(d); };
    const sink = {
      router: (r) => {
        if (!want.router || known.router.has(r.id)) return;
        const row = finishRoute(r);
        if (row.used.skills.length || row.used.mcp_tools.length) count('router_with_use');
        emit('router', row);
      },
      trimmer: (p) => {
        const ds = ['trim', 'trim-v2'].filter((d) => want[d] && !known[d].has(p.id));
        if (!ds.length) return;
        const row = finishTrim(p, out);
        if (row.referenced_lines.length) count('trim_referenced');
        for (const d of ds) emit(d, d === 'trim' ? (({ last_assistant_text, ...r }) => r)(row) : row);
      },
      skip: (why) => { s.skipped[why] = (s.skipped[why] || 0) + 1; },
    };
    const guardSink = {
      known: (id) => ['screen', 'stop', 'compact'].some((d) => known[d]?.has(id)),
      screen: (row) => { if (!known.screen.has(row.id)) emit('screen', row); },
      stop: (row) => { if (!known.stop.has(row.id)) emit('stop', row); },
      compact: (row) => { if (!known.compact.has(row.id)) emit('compact', row); },
      skip: sink.skip,
    };
    try {
      if (want.router || want.trim || want['trim-v2']) await mineFile(t, sink);
      if (want.screen || want.stop || want.compact) await mineGuards(t, guardSink, want, out, hasSecret);
    } catch (e) { s.skipped.error = (s.skipped.error || 0) + 1; console.error(`skip ${t.file}: ${e.message}`); }
  }
  await Promise.all(Object.values(streams).map((st) => new Promise((r) => st.end(r))));
  const summary = { mined_at: new Date().toISOString(), datasets, added: stats };
  fs.appendFileSync(path.join(out, 'stats.jsonl'), JSON.stringify(summary) + '\n');
  console.log(JSON.stringify(summary, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main(process.argv.slice(2));
