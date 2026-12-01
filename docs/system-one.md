# system-one

A Claude Code plugin that puts small typed models next to Claude: Jev (TypeSafe) and the Cloudflare Workers AI models Clairic and Clef. It ships MCP tools Claude can call, and hooks that route prompts, trim tool output, check stops and help compaction. Every hook starts in shadow: it computes what it would do, logs it, and changes nothing.

## Install

```
/plugin marketplace add francescofioredev/agent-skills
/plugin install system-one@francesco-skills
```

It needs Node 22 and nothing else; there is no `npm install`.

Credentials are read at call time and never logged:

- Jev: `TYPESAFE_API_KEY`, or the key alone in `~/.config/typesafe/api_key`.
- Clairic and Clef: `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`, or the same two lines in `~/.config/cloudflare/workers-ai.env`.

A missing credential makes that provider return a clear error (`clef credentials: cloudflare credentials missing: …`); hooks then do nothing and Claude carries on.

Data (logs, spend, saved outputs) goes to the plugin data dir Claude Code gives the plugin, else `SYSTEM_ONE_DATA`, else `~/.local/share/system-one/data`.

## Tools

<!-- tools -->

## Router

<!-- router -->

## Guards

<!-- guards -->

## Switches and spend

Each hook feature has a mode: `off`, `shadow`, `ab` or `live`. The features are `router`, `trim`, `screen`, `stop` and `compact`.

| Mode | What it does |
|---|---|
| `off` | The hook exits at once. Nothing is called or logged. |
| `shadow` | Default. The work runs in a detached process after the hook has returned, and the result goes to `<data>/shadow/<feature>.jsonl`. Claude sees nothing. |
| `ab` | Live for about half the sessions, shadow for the rest. The split is fixed per session: live when the first byte of `sha256(sessionId + feature)` is even. |
| `live` | The hook's output reaches Claude. Every run is still logged, with `applied: true` when it changed something. |

The mode comes from the first of:

1. the environment, `SYSTEM_ONE_<FEATURE>=live` (for example `SYSTEM_ONE_ROUTER=ab`);
2. `<data>/config.json`, `{"modes": {"router": "live"}}`;
3. `shadow`.

Hooks fail open. An error, a timeout, a provider failure or a budget stop prints nothing, exits 0 and logs the reason.

Spend: every provider call writes a line with its cost to `<data>/calls-<UTC date>.jsonl`. Hook calls stop for the rest of the UTC day once they reach `SYSTEM_ONE_DAILY_USD` (default `1.00`); the line then reads `error: "budget"`. MCP tools are logged but not capped, since Claude calls them on purpose.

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

The status line appends a row each time a rate-limit percentage changes to `~/.claude/usage/rate-limits.jsonl`, which the forecast backtest reads.

## Going live

A feature moves one mode at a time, and only on numbers from the scripts above.

1. `shadow` → `ab`: the offline scorer passes, and `shadow-report.mjs` shows an error rate at or below 2% (budget stops excluded), p95 within the hook's timeout, and spend under the daily cap.
2. `ab` → `live`: set `SYSTEM_ONE_<FEATURE>=ab` (or `config.json`) in the test workspaces for about a week. Sessions split by the session id hash. The feature goes `live` when `cost-per-task.mjs` shows a lower cost per successful task in the live arm and a success rate that is not worse, over at least 100 tasks per arm.

Anything worse, or too few tasks, keeps the feature where it is.
