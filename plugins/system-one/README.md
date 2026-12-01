# system-one

A Claude Code plugin that lets Claude ask small, cheap models typed questions. It uses Jev from [TypeSafe](https://typesafe.ai) and the Clairic and Clef models on [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/).

It gives Claude seven tools, such as "find the lines of this log that answer my question" or "does this screenshot match the design". It also has six hooks that can route prompts, trim long tool output, screen fetched pages for prompt injection, check claims before Claude stops, keep notes across compaction, and scale down Chrome screenshots. **Every hook is off until you switch it on.**

It is for people who use Claude Code and want to try these models on real work, and measure whether they help, before trusting them.

system-one is unofficial. It is not affiliated with or endorsed by TypeSafe or Cloudflare.

The full reference (how each hook decides, the scores, the eval scripts) is in [docs/system-one.md](../../docs/system-one.md).

## Install

You need Claude Code and Node 22. There is no `npm install`.

In Claude Code:

```
/plugin marketplace add francescofioredev/agent-skills
/plugin install system-one@francesco-skills
```

Or from a shell:

```sh
claude plugin marketplace add francescofioredev/agent-skills
claude plugin install system-one@francesco-skills
```

Install prints `10 userConfig options not yet set`. That is expected: set the credentials next (see [Settings](#settings)), or pass them at install with `--config KEY=VALUE`, once per option.

Restart Claude Code after installing. The MCP server starts and lists its tools even with no credentials; a tool then answers with an error saying which credential is missing.

## Credentials

You need a TypeSafe key for Jev and a Cloudflare account id and token for Clairic and Clef. Either one alone is fine: each tool says which provider it uses.

**TypeSafe key** (for `find_in`, `judge` on text, `rerank`, `verify_quote` and every hook):

1. Sign in at [console.typesafe.ai/keys](https://console.typesafe.ai/keys).
2. Create a key and copy it.

**Cloudflare account id and token** (for `extract`, `judge` on images, `compare_screens` and `forecast`):

1. Sign in to the [Cloudflare dashboard](https://dash.cloudflare.com/).
2. Open **Workers AI** and choose **Use REST API**.
3. Copy the **Account ID**.
4. Choose **Create a Workers AI API Token**, then **Create API Token**, and copy the token.

A custom token works too if it has the `Workers AI - Read` and `Workers AI - Edit` permissions. These steps follow Cloudflare's [REST API guide](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) and TypeSafe's [quickstart](https://docs.typesafe.ai/introduction/quickstart).

## Settings

Claude Code stores the plugin options for you. The three credentials are stored as secrets. Set them in any of three ways.

- **In Claude Code:** run `/plugin`, pick system-one, then configure it.
- **From a shell:** pipe a JSON object of strings. Options you leave out keep their value.

  ```sh
  echo '{"typesafe_api_key":"<key>","cloudflare_account_id":"<id>","cloudflare_api_token":"<token>"}' \
    | claude plugin configure system-one@francesco-skills --values-stdin
  ```

  `claude plugin configure system-one@francesco-skills --json` prints every option and its current value. Secrets show as `""` there even when set; the `configured` list says which options have a value.
- **From the environment:** leave an option empty and the plugin reads the variable instead. Export all three before starting Claude Code:

  ```sh
  export TYPESAFE_API_KEY=<key>
  export CLOUDFLARE_ACCOUNT_ID=<id>
  export CLOUDFLARE_API_TOKEN=<token>
  ```

| Option | What it sets | Environment variable |
|---|---|---|
| `typesafe_api_key` | Jev key | `TYPESAFE_API_KEY` (used when the option is empty) |
| `cloudflare_account_id`, `cloudflare_api_token` | Clairic and Clef | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` (used when the option is empty) |
| `router`, `trim`, `screen`, `stop`, `compact` | Each hook's mode: `default`, `off`, `shadow`, `ab` or `live` | `SYSTEM_ONE_ROUTER` and so on (wins over the option) |
| `browse` | The browse hook's mode, same values | `SYSTEM_ONE_BROWSE` (wins over the option) |
| `browse_scale` | Scale the browse hook gives a Chrome screenshot or zoom that sets none: 0.25 to 1, default 0.5 | — |
| `look` | Reserved for a later hook; it does nothing yet | `SYSTEM_ONE_LOOK` |
| `daily_usd` | Daily spend cap for hooks, default 1 | `SYSTEM_ONE_DAILY_USD` (wins over the option) |
| `usage_log` | Where the usage recorder writes | `SYSTEM_ONE_USAGE_LOG` (wins over the option) |
| `tool_loading` | Which tools load up front instead of behind tool search: `core` (the default: `find_in`, `judge`, `rerank`, `extract`, `verify_quote`), `always` (all seven) or `deferred` (none). An empty or unknown value means `core`. | — |

Credentials are read when a call is made and are never logged.

A tool loaded up front puts its full schema in every request. Measured as the input tokens of a `claude -p` run that calls no tool, on Claude Code 2.1.322 with Sonnet, against `deferred`: `core` adds 2,029 input tokens and `always` 2,686. `deferred` itself adds 331 over no plugin. A deferred tool adds only its name until Claude finds it through tool search.

## Costs

You pay TypeSafe and Cloudflare directly, on your own accounts. Every tool answer carries `usd`, the cost of that call, and every call is logged with its cost (see [Logs](#logs)).

Measured costs:

| What | Cost | Latency p50 / p95 |
|---|---|---|
| One Jev yes/no question, such as `judge` on a short text | $0.000025 per call (median of 299 calls) | |
| `compare_screens` | $0.0013 per compare, $0.0017 at p95 | |
| `router` hook | $0.024 per 100 prompts | 370 / 472 ms |
| `trim` hook | $0.029 per 100 tool outputs | 191 / 281 ms |
| `screen` hook, WebFetch | $0.0064 per 100 pages | 170 / 231 ms |
| `stop` hook | $0.013 per 100 turns | 186 / 260 ms |
| `compact` hook | $0.0070 per 100 compactions | 180 / 264 ms |
| `browse` hook | $0, no model call | |

The hook numbers come from offline runs on real sessions, described in [docs/system-one.md](../../docs/system-one.md). Your costs depend on how long your prompts and tool outputs are.

Hooks stop calling models for the rest of the UTC day once they have spent `daily_usd` (default $1.00). The cap counts hook calls only. Tools are logged but not capped, because Claude calls them on purpose.

## Data sent to each provider

Nothing is sent while hooks are off and Claude calls no tool. Every request first passes through a redactor that replaces private keys, bearer and basic auth values, common API key formats and `KEY=`, `TOKEN=`, `SECRET=`, `PASSWORD=` style assignments with `[REDACTED]`.

| Feature | Provider | What leaves your machine |
|---|---|---|
| `router` hook | TypeSafe | Your prompt, and the names and descriptions of your skills and MCP servers |
| `trim` hook | TypeSafe | Bash and MCP tool output over 8000 characters |
| `screen` hook | TypeSafe | WebFetch output, and the output of MCP servers you list in `SYSTEM_ONE_SCREEN_MCP` |
| `stop` hook | TypeSafe | The claims in Claude's last answer and that turn's tool calls |
| `compact` hook | TypeSafe | Open todos, edited file names, failed commands and recent requests |
| `browse` hook | None | Nothing; it only edits the screenshot call |
| `find_in`, `judge` (text), `rerank`, `verify_quote` | TypeSafe | The text, file or candidates Claude passes |
| `extract`, `judge` (images), `compare_screens` | Cloudflare | The text, PDF or images Claude passes |
| `forecast` | Cloudflare | Your rate-limit percentages for the current window |

The key goes only to TypeSafe and the token only to Cloudflare. Logs stay on your machine.

To opt out:

- **One hook:** set its option to `off`, or leave it at `default` (off unless you set it elsewhere).
- **All tools:** leave the credentials empty, or disable the `system-one` server with `/mcp`.
- **Only Cloudflare:** leave the Cloudflare options empty. The TypeSafe tools and hooks still work.

## Tools

Claude decides when to call a tool. `find_in`, `judge`, `rerank`, `extract` and `verify_quote` load up front; `compare_screens` and `forecast` wait behind tool search until Claude looks for them. The `tool_loading` [setting](#settings) changes this. A bundled skill, `system-one-tools`, tells Claude when each one fits. You can also ask for one by name, and naming it is the reliable way: without the name, Claude may grep or answer by itself instead. An `unsettled` answer or an error always means "Claude checks it itself".

The answers below show the shape. The numbers in them are made up.

**`find_in`** (TypeSafe). Finds the lines of a long file that answer one question.

> Use find_in on build.log: where does the first test failure start?

```json
{ "verdict": "found", "p_found": 0.93, "lines_total": 4210,
  "ranges": [{ "start": 1802, "end": 1810, "text": "1802: FAIL test/api.test.mjs ..." }],
  "usd": 0.0004, "path": "build.log" }
```

`verdict` is `found`, `not here` or `unsettled`.

**`judge`** (TypeSafe for text, Cloudflare for images). Answers one typed question: `noul` (yes or no), `choice` (one of your options) or `score` (one of your ordered levels).

> Use judge on CHANGELOG.md: does it mention a breaking change?

```json
{ "kind": "noul", "model": "jev-1.14.0", "usd": 0.000025, "p_true": 0.88, "answer": true, "unsettled": false }
```

A `choice` answer carries `probabilities`, `confidence` and `answer`. A `score` answer adds `label` and `expected`.

**`rerank`** (TypeSafe). Orders candidates by how well they match a query.

> Rerank these 40 issue titles by how well they match "login fails on Safari", top 5.

```json
{ "results": [{ "id": "12", "text": "Safari: session cookie dropped", "p_match": 0.91, "bm25": 7.2, "unsettled": false }],
  "shortlisted": 30, "total": 40, "usd": 0.0008 }
```

**`extract`** (Cloudflare). Pulls typed fields out of text, a PDF or screenshots.

> Use extract on invoice.pdf: invoice number, total as a number, due date.

```json
{ "fields": {
    "invoice_number": { "value": "INV-0042", "p_null": 0.01, "confidence": 0.97 },
    "total": { "value": 1250, "p_null": 0.02, "confidence": 0.94 },
    "due_date": { "value": "2026-03-31", "p_null": 0.05, "confidence": 0.9 } },
  "model": "clairic-flash", "usd": 0.0009 }
```

A list field stops at 10 items unless you set `max_items`; `capped: true` means there were more. Answers may carry extra fields, such as `batched`.

Field types are Clairic's: `text`, `number`, `compute`, `date`, `time`, `datetime`, `duration`, `boolean`, `enum`, `object`, `list`, `estimate`, `forecast`. `string`, `integer`, `float` and `bool` are accepted and mapped to `text`, `number` (`integer` also sets `integer: true`) and `boolean`; any other type is a tool error. Images plus PDF pages are limited to 4 per call, 4 MiB each and 8 MiB combined; over that, the tool returns an error and you split the input across calls.

**`verify_quote`** (TypeSafe). Checks that a quote appears in a source, and optionally that it supports a claim.

> Use verify_quote to check that notes.md says "The migration ran on staging only."

```json
{ "verdict": "verified", "method": "exact", "lines": [88, 88], "text": "The migration ran on staging only.", "usd": 0 }
```

`verdict` is `verified`, `contradicted`, `unsupported` or `unsettled`. An exact match is checked in code and costs nothing. Exact means character for character and case-sensitive; only runs of whitespace, curly quotes and long dashes are evened out. Anything else, including a quote that differs only in case or a quote with a `claim`, goes to Jev:

```json
{ "verdict": "verified", "method": "jev", "relation": "supports", "confidence": 0.93,
  "probabilities": { "supports": 0.93, "contradicts": 0.02, "says_nothing": 0.05 },
  "lines": [85, 91], "exact_quote_found": false, "usd": 0.000017 }
```

**`compare_screens`** (Cloudflare). Compares a design screenshot with a screenshot of the built page, at the same viewport.

> Compare design/home.png with shots/home.png. Check "button Get started" and "badge New".

```json
{ "overall": { "level": 3, "label": "closely", "expected": 2.8, "confidence": 0.82, "unsettled": false },
  "aspects": { "spacing": { "p_differ": 0.74, "differs": true, "unsettled": false } },
  "differ": ["spacing"],
  "elements": [{ "name": "badge New", "present": false, "differs": null, "p": { "present": 0.08, "same": 0.4 } }],
  "missing": ["badge New"], "different": [], "unsure": [],
  "model": "clef-flash", "calls": 2, "usd": 0.0013 }
```

It is a first pass to point your own look, not a sign-off.

**`forecast`** (Cloudflare, plus a code baseline). Forecasts your Claude rate-limit usage at the next reset. It needs readings from the [usage recorder](#usage-recorder).

> Use forecast: will I hit my five-hour limit before it resets?

```json
{ "window": "five_hour", "now": "2026-03-02T14:00:00.000Z", "used_percentage": 62, "resets_at": "2026-03-02T16:00:00.000Z",
  "baseline": { "method": "burn", "pct_per_hour": 15.5, "eta": "2026-03-02T16:27:00.000Z", "hits_before_reset": false },
  "clairic": { "at_reset": 91.5, "hits_before_reset": false, "eta": null, "steps": [64, 67], "step_minutes": 10, "model": "clairic-flash", "usd": 0.0003 } }
```

Without Cloudflare credentials it still returns `baseline`. With only a few readings the forecast is flat.

## Hooks

There are six hooks. Each one has its own switch.

| Hook | Runs on | What it does when live |
|---|---|---|
| `router` | Each prompt | Adds a one-line hint naming the skill or MCP server that fits the prompt. It never loads anything. |
| `trim` | Bash and MCP output over 8000 characters | Replaces long output with its first and last lines plus the lines that matter, and saves the full output to a file. |
| `screen` | WebFetch output, and MCP servers you list | Removes passages that look like prompt injection. |
| `stop` | Claude finishing a turn | Sends Claude back when it claims something ("tests pass") that its tool calls do not support. |
| `compact` | Compaction | Keeps a short note of open work and puts it back after compaction. |
| `browse` | Chrome `computer` and `browser_batch` calls | Adds `scale` (default 0.5, about a quarter of the image tokens) to each screenshot or zoom that sets none. Skipped in auto mode. |

Each hook has four modes:

| Mode | What happens |
|---|---|
| `off` | The default. The hook exits at once. Nothing is sent or logged. |
| `shadow` | The hook works out what it would do, in the background, and logs it. Claude sees nothing. |
| `ab` | Live in about half your sessions and shadow in the rest, fixed per session. |
| `live` | Claude gets the hook's output. Every run is still logged. |

The mode comes from the first of these that is set:

1. the environment, such as `SYSTEM_ONE_TRIM=shadow`;
2. the plugin option, unless it is `default`;
3. `config.json` in the plugin's [data folder](#logs), such as `{"modes": {"trim": "shadow"}}`, a file you write by hand;
4. `off`.

To try one hook in shadow, set its option:

```sh
echo '{"screen":"shadow"}' | claude plugin configure system-one@francesco-skills --values-stdin
```

For one session only, set the variable when you start Claude Code:

```sh
SYSTEM_ONE_SCREEN=shadow claude
```

To switch it off again, set the option to `off` (or `default`). Restart Claude Code after changing an option.

Start in `shadow`. Move a hook to `ab` or `live` only when its numbers say so. The measured verdicts so far: `screen` on WebFetch is a candidate for `ab`; `router`, `trim`, `stop` and `compact` are not yet, for the reasons in [Going live](../../docs/system-one.md#going-live).

Hooks fail open. On an error, a timeout, a missing credential or a budget stop, a hook prints nothing and Claude carries on.

To screen MCP servers as well as WebFetch, list them by name: `SYSTEM_ONE_SCREEN_MCP=docs,search`, or `"screen_mcp": ["docs"]` in `config.json`.

## Logs

Everything is written to the plugin's data folder. Claude Code creates it, empty, at install:

```
<config dir>/plugins/data/system-one-<marketplace>/
```

`<config dir>` is your Claude config folder (`~/.claude` unless you set `CLAUDE_CONFIG_DIR`), so after the install above the folder is `~/.claude/plugins/data/system-one-francesco-skills/`. A plugin loaded with `--plugin-dir` uses `system-one-inline` instead. Outside Claude Code the folder is `SYSTEM_ONE_DATA`, else `~/.local/share/system-one/data`.

| File | What is in it |
|---|---|
| `calls-<UTC date>.jsonl` | One line per model call: feature, model, time, cost, and `error` when it failed (`"budget"` after a budget stop) |
| `shadow/<hook>.jsonl` | One line per hook run: the mode, what it would do or did, and `error` when it failed |
| `outputs/<id>.txt` | Full tool output saved before `trim` or `screen` changed it |
| `config.json` | Optional, written by you: hook modes and `screen_mcp` |

## Usage recorder

`forecast` needs readings of your rate-limit usage. Claude Code gives these only to the status line, so the plugin cannot record them by itself. `scripts/statusline-usage.mjs` does it: it reads the status-line JSON on stdin, appends a row when a reading changes, and prints nothing.

1. Copy `statusline-usage.mjs` to a stable place, such as `~/.claude/statusline-usage.mjs`. After a marketplace install it is at `<config dir>/plugins/cache/francesco-skills/system-one/<version>/scripts/statusline-usage.mjs`; that path changes with each update, so copy it rather than pointing at it.
2. Wrap your status-line command in a small script:

   ```sh
   #!/bin/sh
   input=$(cat)
   printf '%s' "$input" | node ~/.claude/statusline-usage.mjs
   printf '%s' "$input" | <your status line command>
   ```

3. Point `statusLine.command` in `~/.claude/settings.json` at that script.

Rows go to `~/.claude/system-one/usage.jsonl`, or to `SYSTEM_ONE_USAGE_LOG` or the `usage_log` option. Each row is `{ts, account, window, used_percentage, resets_at}`, where `account` is the name of your `CLAUDE_CONFIG_DIR` folder, or `default`.

The script reads only `rate_limits` from the status-line JSON. To test it by hand:

```sh
echo '{"rate_limits":{"five_hour":{"used_percentage":42.5,"resets_at":1796148000},"seven_day":{"used_percentage":13,"resets_at":1796428800}}}' \
  | node ~/.claude/statusline-usage.mjs
```

`resets_at` is in Unix seconds. A repeated reading adds no row.

### Optional: record usage while Claude Code is closed

The status line records only while Claude Code is open. If you want readings between sessions, you can poll your usage yourself. **This uses an undocumented Anthropic endpoint that may change or stop working at any time.** Nothing in the plugin runs it; it runs only if you schedule it, and it fails silently.

The script below is for macOS with the default config folder. It reads your Claude Code login token from the Keychain and sends it only to `api.anthropic.com`.

```sh
#!/bin/sh
tok=$(security find-generic-password -s "Claude Code-credentials" -w 2>/dev/null \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(JSON.parse(s).claudeAiOauth.accessToken||"")}catch{}})')
[ -n "$tok" ] || exit 0
curl -sS --max-time 8 \
  -H "Authorization: Bearer $tok" \
  -H "anthropic-beta: oauth-2025-04-20" \
  https://api.anthropic.com/api/oauth/usage 2>/dev/null \
| node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const u=JSON.parse(s),r={};for(const w of["five_hour","seven_day"]){const x=u[w];if(typeof x?.utilization==="number")r[w]={used_percentage:x.utilization,resets_at:x.resets_at?Math.floor(Date.parse(x.resets_at)/1000):null}}process.stdout.write(JSON.stringify({rate_limits:r}))}catch{}})' \
| node ~/.claude/statusline-usage.mjs
exit 0
```

Run it every 10 minutes with cron or launchd. To stop, remove the schedule.

## Measuring (optional)

The `eval/` folder has scripts that mine your own Claude Code transcripts into datasets and score each hook on them. You do not need them to use the plugin. After a marketplace install they are in `<config dir>/plugins/cache/francesco-skills/system-one/<version>/eval/`. They read logs from `SYSTEM_ONE_DATA`, else `~/.local/share/system-one/data`; to report on the plugin's real logs, set `SYSTEM_ONE_DATA` to its [data folder](#logs). A script run without its arguments prints its usage. Datasets stay on your machine, in `~/.local/share/system-one/eval/`. See [Measuring](../../docs/system-one.md#measuring).

## Impact

How system-one is measured, the baseline taken before v2 went live and the limits of both are in [IMPACT.md](IMPACT.md). Baseline over 40 sessions and 339 tasks: $10.10 per successful task [6.91, 13.78] at list prices, success rate 0.876 [0.834, 0.916]. A/B verdicts come from `eval/impact/report.mjs --ab router,trim`. On the 24-task benchmark (`eval/impact/bench/bench.mjs`, 144 runs, sonnet) both arms succeeded on 72/72 runs, and cost per run was $0.0348 without the plugin and $0.0341 with it, a difference of −$0.0007 [−0.0076, 0.0053]: no measurable saving. The model rarely called the plugin's tools there; IMPACT.md has the per-type results.

## Troubleshooting

- **A tool says `typesafe credentials missing` or `cloudflare credentials missing`.** Set the options (see [Settings](#settings)) or export the variables before starting Claude Code, then restart it.
- **A hook does nothing.** Check its mode: `claude plugin configure system-one@francesco-skills --json` (`inputs` for modes, `configured` for which secrets are set), then any `SYSTEM_ONE_<HOOK>` variable, then `config.json`. With the mode right, look for an `error` in `shadow/<hook>.jsonl`.
- **Hooks stopped for the day.** `calls-<date>.jsonl` shows `"error":"budget"`. Raise `daily_usd`, or wait for the next UTC day.
- **The tools do not show up.** Run `/mcp` and check that the `system-one` server is connected. Check that `node --version` prints 22 or later.
- **Claude says no tool can do it, or greps instead.** Name the tool in your prompt: "Use forecast: …", "Use verify_quote to …".
- **`forecast` says `no samples file: <path>`.** Set up the [usage recorder](#usage-recorder) and let it record a few readings.

## Uninstall

```sh
claude plugin uninstall system-one@francesco-skills
```

Uninstalling from the last scope where the plugin is installed deletes its data folder (logs, spend, saved outputs) and its saved options, including the credentials Claude Code keeps in your system's secure credential store. Add `--keep-data` to keep the data folder; the options are deleted either way. See Claude Code's [plugin uninstall reference](https://code.claude.com/docs/en/plugins/cli-reference#plugin-uninstall).

Some files live outside the data folder, and uninstall leaves them:

- the usage log, `~/.claude/system-one/usage.jsonl`, and its `usage.jsonl.state.json` (or wherever `usage_log` pointed);
- your copy of `statusline-usage.mjs`, the status-line wrapper, and the poller schedule if you set one up;
- `~/.local/share/system-one/`, if you ran the eval scripts or used the plugin outside Claude Code.

Delete them by hand if you no longer want them.
