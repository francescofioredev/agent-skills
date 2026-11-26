# orchestrate

Runs a task as an orchestrator over parallel subagent lanes. You talk to one session; it plans, launches role agents (implementer, code-reviewer, integrator, verifier and others), relays between them, decides the small questions and brings you only the ones lanes cannot settle.

```bash
npx skills add francescofioredev/agent-skills --skill orchestrate -g
```

## Why use it

One long session does everything in sequence and fills its context. Hand-run parallel sessions are fast but you become the coordinator: briefs, worktrees, who owns which files, merge order. This skill makes that coordination its job. Each lane gets a brief with the files it owns and what it must keep. Claims stop two sessions editing the same area. Final numbers (migrations, ADRs) are assigned once at merge. It brings you only the questions the docs cannot settle.

It started as a written-down version of the manual approach: decide which phases can run in parallel, one subagent per phase, a worktree each.

## When not to use it

- **Small or sequential work.** Every spawn costs about 30k tokens before it does anything. Two independent parts is the floor; for one part, work in one session.
- **Cost.** An early version spent more on orchestration and review than on code: in one day, 22% of spend was code, 32% reviews, 28% the orchestrator. Context re-reads were 58%. Now `lean` is the default (one review per wave, 2-5 lanes) and each lane's model follows the weight of its work, Opus for heavy and Sonnet for light and `full` is for code that touches production, money or credentials. Gate 0 asks which one applies.
- **Permission prompts.** Lanes used to ask you to add allow rules before a wave. They no longer do; they run in the session's permission mode and report a refused action as a command for you. Mixed modes between peer sessions still hold messages until approved, so keep them aligned.
- **Session limits.** A wave can hit the account's usage window. The skill pauses lanes above 95% and writes `state.md`, but a large wave can still stop you for the week.
- **Small personal projects.** The fleet state repo can be more overhead than help there. A repo overlay can also force `full`, which costs more.

## In practice

- **Developer tool, Oct 2026.** Six PRs merged by the lead in one morning, with a verifier pass after each. The acceptance run copied 3,239 files with 0 failed.
- **Agent project, Oct-Nov 2026.** One wave produced 40 lane reports; work packages merged at a green local check because CI minutes were limited.
- **Product repo, Nov 2026.** Nine PRs merged, one flake fixed, one ADR written; an experiment cost about $5 of a $9 budget.
- **Website launch, Nov 2026.** Two lanes, production live, 26 of 26 checks passing.

## When it triggers

Any task with two or more independent parts, `/orchestrate`, and phrases such as "in parallel", "lanes", "subagents", and the Italian "in parallelo", "orchestra", "fallo in autonomia".

## Profiles

| | `lean` (default) | `full` |
|---|---|---|
| For | personal tools, prototypes | public code, production, money, credentials, customer data |
| Review | one static Sonnet review of the merged wave | deep review per PR (Opus), re-review of each delta |
| UI | the implementer compares each reference board with its built page at the same viewports | `ui-reviewer` against reference components |
| Merge | each implementer merges its own PR at green CI | a standing integrator owns the merge queue |
| Planner | only with 3+ lanes or several repos | always |

Gate 0 asks which profile applies. Every spawn costs about 30k tokens before it does any work, so `lean` keeps lanes few (2–5). Lanes compact at 150k and never wait on CI; the orchestrator runs on Opus and hands off at 150k.

Lane worktrees live under `<workspace>/.worktrees`, never inside a repo. Whoever merges a lane removes its worktree, and a wave is `open`, `paused` or `closed`; closing it removes clean worktrees and tool caches.

## What is in the folder

| Path | What |
|---|---|
| `SKILL.md` | the orchestrator's procedure: Gate 0, waves, briefs, question tiers, integration, cost rules |
| `roles/*.md` | the role agents, each with Claude Code frontmatter; `roles/_common.md` is appended to every one |
| `scripts/fleet` | registry and wave CLI: area claims, numbered-resource reservations, wave dirs, decisions, checkpoints (Python 3, stdlib only) |
| `scripts/sync-agents` | installs the roles as Claude Code agents |
| `references/protocol.md` | the state repo's protocol: layout, session ids, registry format, commands |
| `references/linear.md` | Linear tracking: object model, who writes what, the overlay `## Linear` section, the manifest, setup and backfill |
| `scripts/fleet-linear` | `fleet linear setup, plan, apply, status` apply a manifest to Linear idempotently; `wave, ask, update, close` cover a wave's lane issues, questions, project update and close check (Python 3, stdlib only) |
| `assets/templates/wave/` | files `fleet wave new` copies into a new wave |

## Setup

1. Install the agents: `scripts/sync-agents --roles roles` from the skill folder. It writes `~/.claude/agents/<role>.md` and refuses to overwrite files it did not write (`--force` to override, `--check` to detect drift).
2. Create the state repo, ideally private, and point `FLEET_ROOT` at it:

   ```bash
   mkdir -p ~/fleet/templates && cp -R <skill folder>/assets/templates/wave ~/fleet/templates/
   git -C ~/fleet init && git -C ~/fleet add . && git -C ~/fleet commit -m "Start fleet state"
   export FLEET_ROOT=~/fleet
   ```

   Add a remote to share state across machines and accounts; the push is the lock. Without one, writes stay local.
3. Optional: a per-repo overlay at `<repo>/.claude/orchestrate.md` with that repo's merge mode, verify commands and hot files.
4. Optional, for Linear: store a personal API key with `security add-generic-password -s fleet-linear -a <workspace> -w` (or set `LINEAR_API_KEY`), add a `## Linear` section to the overlay, then run `orchestrate linear setup`. `orchestrate linear backfill` turns past waves into closed issues, one per wave.

## Needs

Claude Code with subagents, Python 3, git and the `gh` CLI.

This folder is generated from a private source repo; changes made here are overwritten on the next publish.
