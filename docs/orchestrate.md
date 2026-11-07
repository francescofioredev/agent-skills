# orchestrate

Runs a task as an orchestrator over parallel subagent lanes. You talk to one session; it plans, launches role agents (implementer, code-reviewer, integrator, verifier and others), relays between them, decides the small questions and brings you only the ones lanes cannot settle.

```bash
npx skills add francescofioredev/agent-skills --skill orchestrate -g
```

## When it triggers

Any task with two or more independent parts, `/orchestrate`, and phrases such as "in parallel", "lanes", "subagents", and the Italian "in parallelo", "orchestra", "fallo in autonomia".

## Profiles

| | `lean` (default) | `full` |
|---|---|---|
| For | personal tools, prototypes | public code, production, money, credentials, customer data |
| Review | one static Sonnet review of the merged wave | deep review per PR (Opus), re-review of each delta |
| UI | one 1440×900 screenshot per changed page | `ui-reviewer` against reference components |
| Merge | each implementer merges its own PR at green CI | a standing integrator owns the merge queue |
| Planner | only with 3+ lanes or several repos | always |

Gate 0 asks which profile applies. Every spawn costs about 30k tokens before it does any work, so `lean` keeps lanes few (2–5) and caps every context at about 150k.

## What is in the folder

| Path | What |
|---|---|
| `SKILL.md` | the orchestrator's procedure: Gate 0, waves, briefs, question tiers, integration, cost rules |
| `roles/*.md` | the role agents, each with Claude Code frontmatter; `roles/_common.md` is appended to every one |
| `scripts/fleet` | registry and wave CLI: area claims, numbered-resource reservations, wave dirs, decisions, checkpoints (Python 3, stdlib only) |
| `scripts/sync-agents` | installs the roles as Claude Code agents |
| `references/protocol.md` | the state repo's protocol: layout, session ids, registry format, commands |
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

## Needs

Claude Code with subagents, Python 3, git and the `gh` CLI.

This folder is generated from a private source repo; changes made here are overwritten on the next publish.
