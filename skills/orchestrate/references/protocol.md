# fleet

> Bundled copy. Here `bin/*` is `scripts/*` and `templates/wave/` is `assets/templates/wave/`. `registry/`, `programs/` and `templates/` live in the state repo at `$FLEET_ROOT`.

Shared state for every coding-agent session you run: any Claude account, Codex, any machine. Git is the sync channel; GitHub push is the lock.

Nothing secret lives here: no tokens, credentials, customer data or transcripts. No product code.

## Layout

```
AGENTS.md                      this protocol (CLAUDE.md links here)
roles/_common.md               rules every role follows
roles/<name>.md                one role: Claude agent frontmatter + tool-neutral body
skills/orchestrate/SKILL.md    the orchestrate skill; ~/.claude/skills/orchestrate links here
bin/fleet                      registry and wave CLI (python3, stdlib only)
bin/sync-agents                installs roles into ~/.claude/agents/
registry/owners.json           area -> owning session
people.json                    optional: org (GitHub owner for the open-PR signal) and people: id, github, hosts, accounts, session_prefix
registry/numbers/<repo>.json   numbered-resource reservations per repo
registry/linear.json           Linear ids per workspace, keyed by manifest ref, written by `fleet linear`
programs/<program>/README.md   repos, overlay path, standing rules
programs/<program>/decisions.md  program-wide decisions, dated, append-only
programs/<program>/waves/<NN>-<slug>/
  plan.md  state.md
  briefs/_common.md  briefs/<lane>.md
  reports/<lane>.md  handoff/<lane>.md  contracts/<lane>.md
templates/wave/                files `fleet wave new` copies
tests/                         CLI tests
```

## Identity

A session id is `<host>/<tool>/<account>/<name>`, e.g. `laptop/claude/work/api-65`.

- `host`: `FLEET_HOST`, else `hostname -s` lowercased.
- `tool`: `FLEET_TOOL`, else `claude` when `CLAUDECODE` is set, `codex` when any `CODEX_` variable is set, else `cli`.
- `account`: `FLEET_ACCOUNT`, else the name of the per-account folder that `CLAUDE_CONFIG_DIR` points into, else `default`.
- `name`: `--as <name>`, else `FLEET_NAME`. Commands that write the registry require a name.

## Root resolution and person

`fleet` finds the state repo from any cwd: `FLEET_ROOT`; else `$FLEET_WORKSPACE/fleet` when cwd is inside `$FLEET_WORKSPACE`; else the nearest ancestor `D` of cwd with `D/fleet/registry/owners.json` (so a worktree under `<workspace>/.worktrees/x` resolves); else the script's own repo. When nothing resolves, hooks exit 0 silently and other commands exit 3. `fleet init` is the one command that needs no state repo; it creates one.

A person is `FLEET_PERSON`, else looked up in `people.json` at the repo root (by host, account, or session-name prefix), else `unknown`. Claims record `person` and `bound` (the Claude session id from `FLEET_SESSION`). "Another person" means a different known `person`; legacy claims without one never count, and a session whose own person is `unknown` is never warned or blocked.

## Hooks

`fleet hook <event>` reads the hook JSON on stdin. Hooks never block on the network, always exit 0 (except the pre-tool block), and say nothing when no state repo resolves. To wire them, add Claude Code hooks whose command is `python3 <skill folder>/scripts/fleet hook <event>`: `SessionStart` (matcher `startup|resume|clear|compact`) runs `session-start`, `UserPromptSubmit` runs `prompt`, `PreToolUse` (matcher `Edit|Write|MultiEdit|NotebookEdit|Bash`) runs `pre-tool`. Hooks are optional: without them nothing is checked automatically, so run `fleet status` at session start and `fleet heartbeat` while you hold claims.

| Event | Does |
|---|---|
| `session-start` | sync (1.5 s timeout), writes `FLEET_SESSION` to `$CLAUDE_ENV_FILE`, prints at most 25 lines: claims held by others, open waves (`Status: open` in `state.md`), handoffs to you, the last 8 activity lines, open PRs by others |
| `prompt` | heartbeats claims bound to this session (or, when `FLEET_NAME` is set, held under that session name, which also rebinds them after `/clear` or resume), at most every 10 min, reading only the local registry unless there is one to refresh (throttle state in `$FLEET_STATE_DIR`, default `~/.cache/fleet`); prints nothing |
| `pre-tool` | maps Edit, Write, MultiEdit, NotebookEdit files and `git push`, `gh pr create|merge` to `<repo>:<path>`; warns on a live claim by another person, blocks (exit 2) when that claim is the whole repo |

Claims older than 12 h show as stale and never block.

## Registry

`registry/owners.json`:

```json
{"areas": {"platform:services/connectors": {
  "session": "laptop/claude/work/w7", "program": "platform", "since": "2026-10-17T09:00:00Z",
  "heartbeat": "2026-10-17T11:00:00Z", "note": "wave 08 connectors"}}}
```

- An area is `<repo>` or `<repo>:<path-or-component>`. Two areas overlap when one is a prefix of the other at a `:` or `/` boundary.
- A claim fails when an overlapping area belongs to another session whose heartbeat is newer than 12 h. An older claim can be taken with `--steal`, which records the previous owner in the note.

`registry/numbers/<repo>.json`:

```json
{"pg": {"floor": 347, "reservations": [
  {"n": 348, "by": "laptop/claude/work/w7", "ref": "PR#312", "at": "…", "state": "reserved"}]}}
```

- A kind is any short name: `pg`, `ch`, `padr`, `doc-page`.
- `reserve` hands out the next contiguous block after `max(floor, highest non-released n)`.
- States: `reserved`, then `used` once merged, or `released`.

`registry/linear.json` maps each manifest `ref` to its Linear id, per workspace; its shape is in the orchestrate skill's `references/linear.md`. `fleet linear` saves it after every write, so a re-run creates nothing twice.

## Commands

All commands print plain lines for scripts; `--json` prints JSON.

| Command | Effect |
|---|---|
| `fleet init [<path>]` | create a state repo at the path or `$FLEET_ROOT`: `registry/`, `programs/`, `templates/wave/`, this protocol as `AGENTS.md`, `.gitignore`; `git init` and a first commit. Rerunning is a no-op; it refuses (exit `2`) when a file it would write already differs |
| `fleet sync` | `git pull --rebase --autostash` |
| `fleet status [--as N]` | owners, this session's claims, unpushed commits |
| `fleet claim <area> --as N [--program P] [--note T] [--steal]` | take an area |
| `fleet release <area> --as N` | drop an area this session owns |
| `fleet heartbeat --as N` | refresh every claim of this session |
| `fleet owners [<prefix>]` | list claims |
| `fleet reserve <repo> <kind> --count K --ref R --as N [--floor F]` | print K numbers, one per line |
| `fleet use <repo> <kind> <n>… --as N` | mark numbers as merged |
| `fleet free <repo> <kind> <n>… --as N` | release numbers |
| `fleet numbers <repo> [<kind>]` | list reservations |
| `fleet wave new <program> <slug>` | create the next `NN-slug` wave dir from templates, print its path |
| `fleet wave current <program>` | print the newest wave dir |
| `fleet decide <program> --as N -m <text>` | append a dated entry to the program's `decisions.md` |
| `fleet checkpoint <program> [-m msg]` | commit and push everything under `programs/<program>/` |
| `fleet whoami [--as N]` | print the session id and the person |
| `fleet log <program> -m <text>` / `--tail N` | append to or tail `programs/<program>/activity.log` (`<ISO time>\t<person>\t<session>\t<text>`); `claim`, `release`, `decide`, `wave new` and `checkpoint` log automatically |
| `fleet handoffs [--to P] [--open]` | list handoff files whose frontmatter has `to:` (and `status: open`) |
| `fleet linear setup <overlay> [-o F]` | turn an overlay's `## Linear` section into a manifest without issues; `Phases:` become milestones |
| `fleet linear plan <manifest> [--offline]` / `apply <manifest> [--yes]` | print the create/update/keep tree; `apply` writes it to Linear (exit `5` on an API error) |
| `fleet linear status [<workspace>]` | counts per kind in `registry/linear.json` |
| `fleet linear metrics <workspace> [--team K]… [--since D] [--json]` | read-only delivery metrics per team, project and phase, and the gates waiting on me |
| `fleet linear wave <wave dir> [--dry-run]` | one issue per lane of `plan.md`, in its `Phase:` milestone; writes the keys into `state.md` and the briefs |
| `fleet linear ask <wave dir> --decision\|--human "<title>" [-m T\|--body-file F] [--assignee me\|none\|NAME] [--dry-run]` | one `decision` or `human` issue in the wave's project and phase, assigned to me by default; prints key and URL |
| `fleet linear update <wave dir> --health on-track\|at-risk\|off-track -m T\|--body-file F [--dry-run]` | the wave's one project update; a rerun edits it |
| `fleet linear close <wave dir>` | lists lane issues not Done or Canceled (exit `4`); changes nothing |
| `fleet hook session-start\|prompt\|pre-tool` | hook entry points, see Hooks |

Exit codes: `0` ok, `2` conflict (area owned, race lost after retries), `3` usage, `4` git failure. `fleet linear` uses `4` for open lane issues (`close`) and `5` for an API error.

## Write protocol

Every registry write: `pull --rebase --autostash`, re-read, mutate, commit only the touched registry file, push. If the push is rejected, drop that commit, pull, and redo the mutation from fresh state, up to 5 times with backoff. A write exists only once the push succeeds.

Wave files (briefs, reports, state) are edited freely and pushed with `fleet checkpoint` at checkpoints: wave launch, every ready line, handoff, wave end, pause.

## Roles

- Each `roles/<name>.md` starts with Claude Code agent frontmatter (`name`, `description`, `model`, `tools` or `disallowedTools`, optional `effort`, `color`).
- The body is tool-neutral and has these sections in order:
  1. `## Mission`
  2. `## Inputs` — what the spawner passes.
  3. `## Rules`
  4. `## Procedure`
  5. `## Output` — the report contract.
  6. `## Stop`
- Every role also follows `roles/_common.md`. `bin/sync-agents` writes `~/.claude/agents/<name>.md` as the role file followed by `_common.md`.
- Codex reads this file through `~/.codex/AGENTS.md`. A Codex session acting in a role reads `roles/_common.md`, then `roles/<name>.md`.

The Model column is the pin in the frontmatter, a fallback only: the orchestrator passes `model` at launch from the weight of the lane's work (orchestrate skill, Models).

| Role | Model | Job |
|---|---|---|
| planner | sonnet | wave plan: hot files, numbers, human-only steps, baseline gates, ≤4 questions |
| implementer | sonnet | one issue, one branch, one PR, stops at the ready line |
| code-reviewer | sonnet (opus in full) | adversarial review of one PR at a pinned sha, read-only |
| integrator | sonnet | merge queue: rebase, regenerate, renumber, gate, merge, push, clean up |
| verifier | sonnet | preflight and post-merge acceptance, interaction checks, pass/fail with evidence |
| ui-reviewer | sonnet (opus in full) | rendered pages against reference components, content rules, must-keep list |
| doc-writer | sonnet | PADRs, design docs, spec pages, applying accepted decisions |
| ops | opus | credentialed, destructive or console work, plan first |
| tracker-writer | sonnet | issue writes from an approved list |
| researcher | sonnet | sourced answers to one question |

## Rules for this repo

- English. Commits are imperative, under 72 characters.
- Never commit secrets or anything copied from a transcript.
- Keep `registry/` writes to the CLI; never hand-edit them while sessions are live.
