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

## Going live
