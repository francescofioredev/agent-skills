# system-one

A Claude Code plugin that puts small typed models next to Claude: Jev (TypeSafe) and the Cloudflare Workers AI models Clairic and Clef. It ships MCP tools Claude can call, and hooks that route prompts, trim tool output, check stops and help compaction. Every hook is off until you switch it on; in shadow it computes what it would do, logs it, and changes nothing.

## Install

```
/plugin marketplace add francescofioredev/agent-skills
/plugin install system-one@francesco-skills
```

It needs Node 22 and nothing else; there is no `npm install`.

Claude Code asks for the plugin options at install; change them later with `/plugin` or `claude plugin configure system-one@francesco-skills`. Every option can be left empty.

| Option | What it sets | Env fallback |
|---|---|---|
| `typesafe_api_key` | Jev key (stored as a secret) | `TYPESAFE_API_KEY` |
| `cloudflare_account_id`, `cloudflare_api_token` | Clairic and Clef (the token is stored as a secret) | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` |
| `router`, `trim`, `screen`, `stop`, `compact` | Each hook's mode; `default` defers to `config.json`, then `off` | `SYSTEM_ONE_<FEATURE>` (wins over the option) |
| `daily_usd` | Daily spend cap for hook calls, default 1 | `SYSTEM_ONE_DAILY_USD` (wins over the option) |
| `usage_log` | Where the usage recorder writes | `SYSTEM_ONE_USAGE_LOG` (wins over the option) |

Credentials are read at call time and never logged. An empty option falls back to its env variable; nothing else is read.

A missing credential makes that provider return a clear error (`clef credentials: cloudflare credentials missing: …`); hooks then do nothing and Claude carries on.

Data (logs, spend, saved outputs) goes to the plugin data dir Claude Code gives the plugin, else `SYSTEM_ONE_DATA`, else `~/.local/share/system-one/data`.

## Tools

The MCP server `system-one` exposes seven tools. The skill `system-one-tools` tells Claude when to call them; an unsettled or error result always means "do it yourself".

| Tool | Model | What it does |
|---|---|---|
| `find_in` | Jev | Numbers the lines of a file or text and asks, in windows of 255 lines, which lines answer the query and whether any does. Returns `found`, `not here` (below 0.35) or `unsettled`, with line ranges and their text. |
| `judge` | Jev for text, Clef for images | One yes/no (Noul), pick (Choice, options shuffled) or score, with probabilities and an `unsettled` flag. |
| `rerank` | Jev | A BM25 shortlist of 30 in code, then one yes/no per candidate; returns the top `top_k` with `p_match`. |
| `extract` | clairic-flash, then clairic | Typed fields from text, PDFs or images. Plain scalar fields go as one object; each field reports `value`, `p_null` and `confidence`. Falls back to `clairic` on an error, a truncated answer or confidence below 0.5. Lists default to 10 items (`max_items`); a full list reports `capped`. Capping cut a measured call from 7,218 to 2,661 input tokens and 963 to 604 ms, with the same answers. |
| `verify_quote` | Jev | An exact match after normalising whitespace, quotes and dashes, in code. Otherwise Jev reads the closest section: `verified`, `contradicted` or `unsupported`. |
| `compare_screens` | Clef | A reference and a built screenshot: an overall match level plus, per aspect (layout, spacing, type, colour, missing content, extra content), whether they differ. Then per element (named by the caller, or seven generic regions): `present`, `differs`, and `missing`, `different` and `unsure` lists. Two or three calls in parallel, p50 $0.0013 and p95 $0.0017 per compare. |
| `forecast` | Clairic and code | Rate-limit usage at reset for `five_hour` or `seven_day`, from the [usage recorder](#usage-recorder) log: the Clairic forecast beside the code baseline (burn rate, or last week's curve). |

Without Cloudflare credentials, `extract`, `judge` on images, `compare_screens` and the Clairic half of `forecast` return an error saying `Cloudflare credentials missing`; `forecast` still includes the baseline.

`compare_screens` asks presence on the built image alone, because presence read off a pair of images was unreliable; sameness is asked on the pair. Generic regions are first checked on the reference, and those absent there are listed in `not_on_reference`. On 11 synthetic defects (8 erased elements, 3 recolours) over 3 boards, with named elements, it caught 9 outright and put the other 2 in `unsure`; identical pairs gave no flags. With generic regions it caught 4 of 11. The prompts were chosen on these pairs, so the recall is optimistic.

## Router

On each `UserPromptSubmit`, the router asks Jev which skill or MCP server fits the prompt. In live mode it only adds a one-line `<skill_relevance>` hint as `additionalContext`. It never loads or invokes anything for Claude.

It works in two passes, ported from the TypeSafe `skill_suggestion` cookbook:

- **Skip.** Some prompts are skipped with no provider call: empty prompts, slash commands, machine payloads, and prompts under 4 words.
- **Pass 1.** One Choice over the whole roster in shuffled order, plus Noul gates.
  - The `action` gate is the mean of three Nouls: acts on the user's system, follows a documented procedure, and prose does not suffice.
  - The `named` gate is one Noul: does the prompt name a specific tool or method.
  - Pass 2 runs only if `action` is at least 0.3 or `named` is at least 0.5.
- **Pass 2.** A Choice over the top 3 plus a reject-all `none_of_these`, with one `fits` Noul per candidate. The winner is picked only if its `fits` is at least 0.5. Other candidates at or above 0.5 follow it, up to 3.

Each line of `shadow/router.jsonl` carries `would` with these fields:

- `action`: `inject` or `none`. A skipped prompt carries `skip` instead of picks.
- `picks`: the chosen roster names, best first. MCP servers appear as `mcp:<server>`.
- `probs`: the `action` and `named` gates, the pass-1 `top` 3, the pass-2 `fits` per candidate, and `none`.
- `unsettled`: true when the best `fits` is between 0.5 and 0.7.
- `hint`: the line live mode would inject.

`applied` is set only in live mode.

**Roster.** The roster is keyed by cwd and cached in `<data>/roster.json`. It holds skills (project, user, synced and enabled plugins) and one entry per MCP server (from `.claude.json`, `.mcp.json` and plugins). Servers are described by tool names seen in recent transcripts. The build reads only frontmatter, config and tool names, never skill bodies or secrets. When an entry is older than 24 h or missing, the hook rebuilds it in a detached child, never inline. To rebuild by hand, run `node plugins/system-one/bin/build-roster.mjs --cwd <dir>`, which takes a repeatable `--cwd` and an optional `--out`.

**Score.** Measured on the private router dataset (1518 prompts, 106 with a gold skill or server in the roster) with `eval/score-router.mjs`:

| | top-1 | top-3 | wrong load | needless load | p50 / p95 | cost |
|---|---|---|---|---|---|---|
| fits ≥ 0.5 (shipped) | 0.16 | 0.21 | 0.84 | 0.28 | 351 / 397 ms | $0.023 per 100 prompts |

With the cookbook default of fits ≥ 0.3, top-1 is 0.17 but the needless load is 0.48. The 0.5 threshold was chosen on this same set, so it is likely overfit. Recall is low because sibling entries compete: a skill and the MCP server it wraps, and broad skills such as `orchestrate`. Keep the router in shadow until the score improves.

## Guards

<!-- guards -->

Four guards, each with its own switch (`trim`, `screen`, `stop`, `compact`), all in shadow by default. Code decides the skips and builds every output; Jev only answers questions. On any error or timeout a guard prints nothing and exits 0. Thresholds live in `lib/questions/guards.mjs`.

**trim** (PostToolUse, Bash and `mcp__*`). It runs on successful output over 8000 chars, and skips images, inputs that name a secret source, and narrowing commands (`head`, `tail`, `grep`, `rg`, `wc` in any pipe segment). `selectLines` picks the lines relevant to the command and to Claude's last message. Live, the output becomes the first 5 lines, the last 10, and each picked range with 2 lines of context, ending with `[full output: <path>, N lines; kept lines a–b, …]`. It passes through when selection is unsettled, finds nothing, or saves under 30%. The would fields are `lines_total`, `lines_kept`, `chars_before`, `chars_after`, `saving` and `p_found`, or `skip`.

**screen** (PostToolUse, text over 200 chars). It checks WebFetch and the MCP servers listed in `SYSTEM_ONE_SCREEN_MCP` or `screen_mcp` in `<data>/config.json` (comma list or array of server names, `*` for all; none by default). It never checks system-one's own tools, inputs that name a secret source, or output that parses as JSON. The text is cut into at most 12 passages, each at least 1500 chars, and Jev asks 4 questions of each one. Live, any passage with P(injection) above 0.70 is removed, and one line goes on top: `[system-one: removed N passage(s) …; full output: <path>]`. The would fields are `passages`, `dropped`, `failed` and `max_injection`. On a screened MCP output with both switches live, `screen` runs first and `trim` reads its result; a switch in shadow runs in the detached child, so it never adds latency to a live one.

**stop** (Stop). It reads the last turn from the transcript and picks outcome claims, such as "tests pass" or "the build is green". Jev checks each claim against the turn's tool calls. It blocks when the risk is at least 0.2 and some claim scores below 0.3. The reason names those claims. It never blocks when `stop_hook_active` is set, or right after a block of its own. Its state is kept in `<data>/stop/<session>.json`. The would fields are `claims`, `paragraphs`, `answerable`, `declines`, `supported`, `risk`, `min_claim` and `unsupported`, or `skip` (`stop_hook_active`, `blocked_last_time`, `short`, `no_evidence` or `no_claims`).

**compact** (PreCompact, then SessionStart `compact`). Code lists open todos, edited files, failed commands and recent requests. Jev keeps the items with P(still needed) of at least 0.3, and keeps all of them if it fails. The hook prints the summary instructions plus the note, at most 10,000 chars, and saves the note to `<data>/compact/<session>.json`. After compaction it re-injects the note as `additionalContext` if the note is under 6 hours old. The would fields are `todos`, `candidates`, `kept`, `note_chars` and `jev_error`.

Full outputs are saved to `<data>/outputs/<sha16>.txt` before any rewrite. Shadow lines go to `<data>/shadow/<feature>.jsonl`. Tests replay fixtures from `plugins/system-one/test/fixtures/guards/`; rebuild them with `node plugins/system-one/test/guards/make-fixtures.mjs`.

**Score.** Measured with `eval/score-trim.mjs --limit 100` on the private trimmer dataset: the first 100 rows by id, all Bash, 50 of them with referenced lines.

| | recall | full-recall rows | chars removed | pass-through | p50 / p95 | cost |
|---|---|---|---|---|---|---|
| shipped | 1.00 | 1.00 | 0.005 | 0.99 | 183 / 287 ms | $0.029 per 100 calls |
| found gate ignored | 0.14 | 0.32 | 0.65 | 0.32 | 193 / 294 ms | $0.029 per 100 calls |

The shipped trimmer acted on 1 row in 100. Its skip reasons were `not_found` 60, `narrowing` 31 and `unsettled` 8. With the gate ignored, it would cut 65% of the characters but lose 86% of the lines Claude used next, so the gate is right to hold back. The scorer gives the selector only the command, while the live hook also passes Claude's last message. Keep trim in shadow, and do not move it to `ab` until a richer query scores better.

## Switches and spend

Each hook feature has a mode: `off`, `shadow`, `ab` or `live`. The features are `router`, `trim`, `screen`, `stop` and `compact`.

| Mode | What it does |
|---|---|
| `off` | Default. The hook exits at once. Nothing is called or logged. |
| `shadow` | The work runs in a detached process after the hook has returned, and the result goes to `<data>/shadow/<feature>.jsonl`. Claude sees nothing. |
| `ab` | Live for about half the sessions, shadow for the rest. The split is fixed per session: live when the first byte of `sha256(sessionId + feature)` is even. |
| `live` | The hook's output reaches Claude. Every run is still logged, with `applied: true` when it changed something. |

The mode comes from the first of:

1. the environment, `SYSTEM_ONE_<FEATURE>=live` (for example `SYSTEM_ONE_ROUTER=ab`);
2. the plugin option of the same name, unless it is `default`;
3. `<data>/config.json`, `{"modes": {"router": "live"}}`;
4. `off`.

To try every hook in shadow, set the five options to `shadow`, or write `{"modes": {"router": "shadow", "trim": "shadow", "screen": "shadow", "stop": "shadow", "compact": "shadow"}}` to `<data>/config.json`.

Hooks fail open. An error, a timeout, a provider failure or a budget stop prints nothing, exits 0 and logs the reason.

Spend: every provider call writes a line with its cost to `<data>/calls-<UTC date>.jsonl`. Hook calls stop for the rest of the UTC day once they reach `SYSTEM_ONE_DAILY_USD`, else the `daily_usd` option (default `1.00`); the line then reads `error: "budget"`. MCP tools are logged but not capped, since Claude calls them on purpose. The cap is per data dir, so each account (`CLAUDE_PLUGIN_DATA`) has its own.

## Measuring

<!-- measure -->

The scripts live in `plugins/system-one/eval/` and run with Node 22. Datasets and run results stay on this machine, in `~/.local/share/system-one/eval/`; nothing mined from transcripts goes into the repo.

| Script | What it gives |
|---|---|
| `mine.mjs --workspace <cwd>` | Mines the transcripts of each workspace into `router.jsonl` (each prompt with the skills and MCP tools used after it) and `trimmer.jsonl` (each tool output with the lines Claude referenced next). |
| `score-router.mjs --impl <module>` | Scores a router against `router.jsonl`: top-1 and top-3 hits, wrong and needless loads, latency and cost. |
| `score-trim.mjs --impl <module>` | Scores a trimmer against `trimmer.jsonl`: share of characters removed, recall of the lines Claude later referenced, latency. |
| `shadow-report.mjs [--since <date>]` | Per feature, from the shadow and calls logs: p50 and p95 time, error rate (budget stops counted apart), spend per day, and the shadow → ab gate. |
| `cost-per-task.mjs --workspace <cwd>` | Cost per successful task, split by each feature's arm, and the ab → live gate. |
| `backtest-forecast.mjs` | Backtests the rate-limit forecast: burn rate and seasonal naive (`lib/forecast-baseline.mjs`) against Clairic. |

A task is one real prompt and everything until the next one, subagent cost included. It succeeded unless the next prompt is a correction (Jev `correction` above 0.6); the last task of a session has no verdict. Prompts are redacted of keys and tokens before Jev sees them.

## Usage recorder

`forecast` and `backtest-forecast.mjs` read rate-limit readings from a JSONL log, one row per change: `{ts, account, window, used_percentage, resets_at}`, where `window` is `five_hour` or `seven_day`, `ts` is Unix seconds and `account` is the basename of `CLAUDE_CONFIG_DIR` (else `default`). A row is written only when the percentage or the reset time of that account and window changed. The log is `SYSTEM_ONE_USAGE_LOG`, else the `usage_log` option, else `~/.claude/system-one/usage.jsonl`.

Claude Code hands these readings only to the status line, so the plugin cannot record them by itself. `plugins/system-one/scripts/statusline-usage.mjs` is a self-contained Node script that does: copy it anywhere and pipe the status-line JSON into it from your status-line command, for example

```sh
#!/bin/sh
input=$(cat)
printf '%s' "$input" | node /path/to/statusline-usage.mjs
printf '%s' "$input" | <your status line command>
```

It prints nothing and ignores bad input. A status line written in Node can instead call `appendSample` from `lib/usage.mjs` once per window.

## Data sent

Hooks and tools send text to TypeSafe (Jev) and Cloudflare Workers AI (Clairic, Clef) only when their credentials are set and the feature is not `off`. Every request passes through `lib/redact.mjs` first, which replaces private keys, bearer and basic auth values, common API key formats, and `KEY=`/`TOKEN=`/`SECRET=`/`PASSWORD=` style assignments with `[REDACTED]`.

| Feature | Provider | What leaves the machine |
|---|---|---|
| `router` | Jev | The prompt and the roster: skill and MCP server names and descriptions. |
| `trim`, `screen` | Jev | The tool output being checked. Outputs of inputs that name a secret source are skipped. |
| `stop` | Jev | The last turn's outcome claims and its tool calls. |
| `compact` | Jev | The listed todos, edited files, failed commands and recent requests. |
| `find_in`, `judge`, `rerank`, `verify_quote` | Jev | The text, file content or candidates Claude passes. |
| `extract`, `judge` on images, `compare_screens` | Clairic, Clef | The text, PDF or images Claude passes. |
| `forecast` | Clairic | The rate-limit percentages of the current window. |

The key and the token go only in the `Authorization` header of their own provider; the Cloudflare account id is part of its API URL. Nothing is sent anywhere else, and the logs under `<data>` stay local.

## Going live

A feature moves one mode at a time, and only on numbers from the scripts above.

1. `shadow` → `ab`: the offline scorer passes, and `shadow-report.mjs` shows an error rate at or below 2% (budget stops excluded), p95 within the hook's timeout, and spend under the daily cap.
2. `ab` → `live`: set `SYSTEM_ONE_<FEATURE>=ab` (or `config.json`) in the test workspaces for about a week. Sessions split by the session id hash. The feature goes `live` when `cost-per-task.mjs` shows a lower cost per successful task in the live arm and a success rate that is not worse, over at least 100 tasks per arm.

Anything worse, or too few tasks, keeps the feature where it is.
