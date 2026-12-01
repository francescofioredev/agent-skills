import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildFor, frontmatter } from '../../scripts/build-roster.mjs';
import {
  categorize,
  categoryQuestions,
  entryKey,
  hintText,
  oneLine,
  pass1Questions,
  pass2Questions,
  preferServer,
  shuffle,
  skipReason,
  subsetFor,
  suggest,
  usable,
  wrappedServer,
} from '../../lib/questions/router.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, '../fixtures/router');
const hook = join(here, '../../hooks/router.mjs');
const roster = JSON.parse(readFileSync(join(fixtures, 'roster.json'), 'utf8'));
const categorized = JSON.parse(readFileSync(join(fixtures, 'roster-categorized.json'), 'utf8'));
const tmp = (p) => realpathSync(mkdtempSync(join(tmpdir(), p)));

const PICK = 'Turn these quarterly sales numbers into a short pptx deck with one chart per region';
const NONE = 'Explain in plain words why the sky looks blue at noon but red at sunset';
const FAIL = 'Draft the migration plan for moving the billing worker to the new queue';

function run(prompt, { seed = true, env = {}, list = roster } = {}) {
  const data = tmp('so-router-');
  const cwd = tmp('so-cwd-');
  if (seed) writeFileSync(join(data, 'roster.json'), JSON.stringify({ [cwd]: list, _built: { [cwd]: new Date().toISOString() } }));
  const e = {
    ...process.env,
    SYSTEM_ONE_DATA: data,
    SYSTEM_ONE_ROUTER: 'live',
    SYSTEM_ONE_TRANSPORT: 'replay',
    SYSTEM_ONE_FIXTURES: join(fixtures, 'providers'),
    CLAUDE_CONFIG_DIR: tmp('so-cfg-'),
    ...env,
  };
  delete e.CLAUDE_PLUGIN_DATA;
  const input = JSON.stringify({ session_id: 's1', hook_event_name: 'UserPromptSubmit', cwd, prompt });
  const r = spawnSync(process.execPath, [hook], { input, env: e, encoding: 'utf8', timeout: 10000 });
  const log = join(data, 'shadow', 'router.jsonl');
  const lines = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
  return { ...r, data, cwd, lines };
}

async function waitFor(file, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (existsSync(file)) return true;
    await sleep(25);
  }
  return false;
}

test('skipReason skips trivial prompts', () => {
  assert.equal(skipReason('/clear now please ok'), 'slash');
  assert.equal(skipReason('fix it'), 'short');
  assert.equal(skipReason('<command-name>x</command-name> and more words'), 'payload');
  assert.ok(skipReason(''));
  assert.equal(skipReason(PICK), null);
});

test('suggest skips trivial prompts without a provider call', async () => {
  const r = await suggest({ prompt: 'fix it', roster });
  assert.equal(r.skip, 'short');
  assert.deepEqual(r.picks, []);
  assert.equal(r.usd, 0);
});


test('shuffle is deterministic and a permutation', () => {
  const a = shuffle([1, 2, 3, 4, 5, 6], 'seed');
  assert.deepEqual(a, shuffle([1, 2, 3, 4, 5, 6], 'seed'));
  assert.deepEqual([...a].sort(), [1, 2, 3, 4, 5, 6]);
});

test('questions carry every roster entry and a reject-all', () => {
  const q1 = pass1Questions(usable(roster), 'x');
  assert.equal(q1.which.type, 'choice');
  assert.equal(Object.keys(q1.which.criteria).length, roster.length);
  const q2 = pass2Questions(roster.slice(0, 3), 'x');
  assert.ok('none_of_these' in q2.which.criteria);
  assert.ok(q2['fits::pptx']);
});

test('frontmatter reads quoted, block and CRLF values', () => {
  assert.deepEqual(frontmatter('---\nname: a\ndescription: "say \\"hi\\""\n---\nbody'), { name: 'a', description: 'say "hi"' });
  assert.deepEqual(frontmatter('---\nname: b\ndescription: >\n  one\n  two\n---\n'), { name: 'b', description: 'one two' });
  assert.deepEqual(frontmatter('---\r\nname: c\r\ndescription: d\r\n---\r\n'), { name: 'c', description: 'd' });
  assert.equal(frontmatter('no frontmatter'), null);
});

test('oneLine and hintText stay on one line', () => {
  assert.equal(oneLine('a\n b   c'), 'a b c');
  assert.ok(!hintText(['pptx', 'xlsx']).includes('\n'));
});

test('buildFor reads frontmatter and server names, never secrets', () => {
  const cfg = tmp('so-cfg-');
  const repo = tmp('so-repo-');
  const plug = tmp('so-plug-');
  const skill = (root, name, desc) => {
    mkdirSync(join(root, name), { recursive: true });
    writeFileSync(join(root, name, 'SKILL.md'), `---\nname: ${name}\ndescription: ${desc}\n---\nSECRET_BODY\n`);
  };
  skill(join(cfg, 'skills'), 'user-skill', 'A user skill.');
  skill(join(cfg, 'skills', 'synced', 'bucket'), 'docs', 'Synced docs.');
  skill(join(repo, '.claude', 'skills'), 'proj-skill', 'A project skill.');
  skill(join(plug, 'skills'), 'plug-skill', 'A plugin skill.');
  mkdirSync(join(repo, '.git'));
  writeFileSync(join(cfg, 'settings.json'), JSON.stringify({ enabledPlugins: { 'demo@market': true, 'off@market': false } }));
  mkdirSync(join(cfg, 'plugins'));
  writeFileSync(join(cfg, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { 'demo@market': [{ scope: 'user', installPath: plug }] } }));
  writeFileSync(join(repo, '.mcp.json'), JSON.stringify({ mcpServers: { db: { command: 'x', env: { TOKEN: 'sk-live-SECRETVALUE' } } } }));
  const prev = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = cfg;
  try {
    const out = buildFor(repo);
    const names = out.map((e) => e.name);
    for (const n of ['proj-skill', 'user-skill', 'anthropic-skills:docs', 'demo:plug-skill', 'mcp:db']) assert.ok(names.includes(n), n);
    const text = JSON.stringify(out);
    assert.ok(!text.includes('SECRETVALUE'));
    assert.ok(!text.includes('SECRET_BODY'));
  } finally {
    if (prev === undefined) delete process.env.CLAUDE_CONFIG_DIR;
    else process.env.CLAUDE_CONFIG_DIR = prev;
  }
});

test('live: a skill prompt injects a one-line hint', () => {
  const r = run(PICK);
  assert.equal(r.status, 0);
  const out = JSON.parse(r.stdout);
  assert.equal(out.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
  assert.match(out.hookSpecificOutput.additionalContext, /^<skill_relevance>.*pptx.*<\/skill_relevance>$/);
  const l = r.lines.at(-1);
  assert.deepEqual(l.would.picks, ['pptx']);
  assert.equal(l.applied, true);
});

test('live: a general prompt picks nothing', () => {
  const r = run(NONE);
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
  assert.deepEqual(r.lines.at(-1).would.picks, []);
});

test('live: a provider error fails open', () => {
  const r = run(FAIL);
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
  const l = r.lines.at(-1);
  assert.ok(l.error);
  assert.notEqual(l.applied, true);
});

test('live: a missing roster fails open and spawns a refresh', async () => {
  const r = run(PICK, { seed: false });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
  assert.ok(await waitFor(join(r.data, 'roster.json')), 'refresh child wrote roster.json');
  const built = JSON.parse(readFileSync(join(r.data, 'roster.json'), 'utf8'));
  assert.ok(Array.isArray(built[r.cwd]));
});

test('category pass: one choice with a general option, plus the gates', () => {
  const q = categoryQuestions();
  assert.equal(Object.values(q).filter((x) => x.type === 'choice').length, 1);
  assert.ok('general_conversation' in q.category.criteria);
  assert.ok(q['gate::prose_suffices'] && q.named);
});

test('subsetFor keeps the settled category and uncategorized entries', () => {
  const sub = subsetFor(categorized, { documents_and_office_files: 0.9 });
  assert.deepEqual(sub.map((e) => e.name).sort(), ['anthropic-skills:docs', 'disk-cleanup', 'pdf', 'pptx', 'xlsx']);
  assert.equal(subsetFor(categorized, { documents_and_office_files: 0.6, web_and_visual_design: 0.4 }), null);
  assert.equal(subsetFor(categorized, { general_conversation: 0.95 }), null);
  assert.equal(subsetFor(categorized, {}), null);
});

test('wrappedServer needs a namespace, mcp__ prefix or tool name, not a product mention', () => {
  const linear = categorized.find((e) => e.name === 'mcp:claude_ai_Linear');
  const figma = { name: 'mcp:plugin_figma_figma', kind: 'mcp', description: 'MCP server plugin_figma_figma.' };
  const byNs = { name: 'figma:figma-use', kind: 'skill', description: 'Load before every write call.' };
  const byPrefix = { name: 'issue-triage', kind: 'skill', description: 'Read before the first mcp__claude_ai_Linear__* call.' };
  const byTool = { name: 'tracker', kind: 'skill', description: 'Wraps list_issues and save_comment for weekly reports.' };
  const mention = { name: 'planner', kind: 'skill', description: 'Plans waves and tracks them in Linear.' };
  assert.equal(wrappedServer(byNs, [linear, figma]), 'mcp:plugin_figma_figma');
  assert.equal(wrappedServer(byPrefix, [linear]), 'mcp:claude_ai_Linear');
  assert.equal(wrappedServer(byTool, [linear]), 'mcp:claude_ai_Linear');
  assert.equal(wrappedServer(mention, [linear, figma]), null);
  assert.equal(wrappedServer(linear, [linear]), null);
  assert.deepEqual(preferServer(['issue-triage', 'xlsx'], [byPrefix, linear, roster[1]]), ['mcp:claude_ai_Linear', 'issue-triage', 'xlsx']);
  assert.deepEqual(preferServer(['issue-triage'], [byPrefix, roster[1]]), ['issue-triage']);
});

test('categorize asks once per new entry and reuses the cache', async () => {
  const saved = { ...process.env };
  Object.assign(process.env, { SYSTEM_ONE_TRANSPORT: 'replay', SYSTEM_ONE_FIXTURES: join(fixtures, 'providers'), SYSTEM_ONE_DATA: tmp('so-cat-') });
  try {
    const pptx = () => [structuredClone(roster.find((e) => e.name === 'pptx'))];
    const cache = {};
    const a = pptx();
    const r1 = await categorize(a, { cache });
    assert.equal(r1.asked, 1);
    assert.deepEqual(a[0].categories, ['documents_and_office_files']);
    assert.deepEqual(cache[entryKey(a[0])], ['documents_and_office_files']);
    const b = pptx();
    const r2 = await categorize(b, { cache });
    assert.equal(r2.asked, 0);
    assert.deepEqual(b[0].categories, ['documents_and_office_files']);
    const c = [{ name: 'unrecorded', description: 'No fixture for this one.' }];
    await categorize(c, { cache });
    assert.equal(c[0].categories, undefined);
    assert.ok(!(entryKey(c[0]) in cache));
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
  }
});

test('live, categorized roster: the category narrows the shortlist', () => {
  const r = run(PICK, { list: categorized });
  assert.equal(r.status, 0);
  assert.match(JSON.parse(r.stdout).hookSpecificOutput.additionalContext, /pptx/);
  const l = r.lines.at(-1);
  assert.deepEqual(l.would.picks, ['pptx']);
  assert.equal(l.would.probs.pool, 5);
});

test('live, categorized roster: a general prompt stops after one call', () => {
  const r = run(NONE, { list: categorized });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
  assert.deepEqual(r.lines.at(-1).would.picks, []);
  assert.equal(r.lines.at(-1).would.probs.top, undefined);
});

test('live, categorized roster: a provider error fails open', () => {
  const r = run(FAIL, { list: categorized });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
  assert.ok(r.lines.at(-1).error);
});
