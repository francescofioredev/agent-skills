# orchestrate

Runs a task as an orchestrator over parallel subagent lanes in Claude Code. You talk to one session. It plans the work, launches role agents (implementer, code-reviewer, integrator, verifier and others), relays between them, decides the small questions, and brings you only the ones the lanes cannot settle.

It is for developers who already use Claude Code and have work that splits into two or more independent parts: several issues in one repo, a change across several repos, a batch of docs. It keeps its shared state (who owns which files, which numbers are taken, what each wave decided) in a small git repo, the *state repo*, through a bundled CLI called `fleet`.

## Why use it

One long session does everything in sequence and fills its context. Hand-run parallel sessions are fast, but you become the coordinator: briefs, worktrees, who owns which files, merge order. This skill makes that coordination its job.

- Each lane gets a brief with the files it owns and what it must keep.
- Claims stop two sessions editing the same area.
- Final numbers (migrations, ADRs) are assigned once, at merge.
- It brings you only the questions the docs cannot settle.

## When not to use it

- **Small or sequential work.** Every spawn costs about 30k tokens before it does anything. Two independent parts is the floor; for one part, work in one session.
- **Cost.** An early version spent more on orchestration and review than on code. In one day, 22% of spend was code, 32% reviews and 28% the orchestrator; context re-reads were 58%. Now `lean` is the default (one review per wave, 2-5 lanes), and each lane's model follows the weight of its work: Opus for heavy work, Sonnet for light. `full` is for code that touches production, money or credentials. Gate 0 asks which one applies.
- **Permission prompts.** Lanes run in the session's permission mode and report a refused action as a command for you. If peer sessions run in different modes, messages between them wait for approval, so keep the modes aligned.
- **Session limits.** A wave can hit the account's usage window. The skill pauses lanes above 95% and writes `state.md`, but a large wave can still stop you for the week.
- **Small personal projects.** The state repo can be more overhead than help there. A repo overlay can also force `full`, which costs more.

## Requirements

| Tool | Version | Needed for |
|---|---|---|
| Claude Code | a version with subagents and skills | running the skill |
| Python | 3.9 or newer, standard library only | `fleet`, `fleet-linear`, `sync-agents` |
| git | any recent version (tested with 2.45) | the state repo, worktrees |
| Node.js with `npx` | 18 or newer (tested with 22) | the installer only |
| GitHub CLI `gh` | optional | PRs, CI checks, the "open PRs by others" line |

Install them on macOS with Homebrew:

```bash
brew install python git node gh
```

On Debian or Ubuntu:

```bash
sudo apt install python3 git nodejs npm
# gh: follow https://github.com/cli/cli/blob/trunk/docs/install_linux.md
```

Check them:

```bash
python3 --version && git --version && node --version
```

git needs an identity for the commits `fleet` makes. If `git config user.email` prints nothing, set `git config --global user.name "<name>"` and `git config --global user.email "<email>"`.

## Install

From the root of the repo you want to orchestrate (project scope, installs to `.claude/skills/orchestrate/`):

```bash
npx skills add francescofioredev/agent-skills --skill orchestrate
```

For every project on this machine (user scope, installs under `~/.claude/skills/`):

```bash
npx skills add francescofioredev/agent-skills --skill orchestrate -g
```

The installer asks which agents to install to. Add `-a claude-code -y` to pick Claude Code and skip the prompts. A project install also writes `skills-lock.json` at the repo root; commit it if you want teammates to get the same version with `npx skills experimental_install`.

What gets installed:

| Path | What |
|---|---|
| `SKILL.md` | the orchestrator's procedure: Gate 0, waves, briefs, question tiers, integration, cost rules |
| `roles/*.md` | the role agents, each with Claude Code frontmatter; `roles/_common.md` is appended to every one |
| `scripts/fleet` | the state CLI: area claims, numbered-resource reservations, wave dirs, decisions, checkpoints, hooks |
| `scripts/sync-agents` | installs the roles as Claude Code agents |
| `scripts/fleet-linear` | optional Linear tracking, run as `fleet linear …` |
| `references/protocol.md` | the state repo's protocol: layout, session ids, registry format, every `fleet` command and exit code |
| `references/linear.md` | Linear tracking: object model, the overlay `## Linear` section, the manifest, setup and backfill |
| `assets/templates/wave/` | the files `fleet init` copies into a new state repo |

Below, `SKILL_DIR` is the installed folder: `.claude/skills/orchestrate` for a project install, `~/.claude/skills/orchestrate` for a user install.

## Configuration

Steps 1 to 4 are required. The rest are optional; the skill works without them and says what it does instead.

1. **Install the role agents.** For this project only:

   ```bash
   python3 $SKILL_DIR/scripts/sync-agents --dest .claude/agents
   ```

   Without `--dest` it writes to `~/.claude/agents/`. It writes one file per role and ends each with a marker line. A file whose last line is not that marker counts as yours: it is skipped with a `skip` line and exit 1, so an agent you edit at the end stops receiving updates until you pass `--force`. `--check` reports drift without writing.

2. **Create the state repo.** Keep it outside your code repos; a private repo if you add a remote.

   ```bash
   python3 $SKILL_DIR/scripts/fleet init ~/fleet-state
   ```

   It creates `registry/`, `programs/`, `templates/wave/`, the protocol as `AGENTS.md`, and a first commit. Rerunning it is safe: it prints `already initialised` when nothing changed, and refuses with exit 2 if you edited a file it would write.

3. **Point `fleet` at it and put it on PATH.** Add to your shell profile (`~/.zshrc` or `~/.bashrc`), with absolute paths:

   ```bash
   export FLEET_ROOT="$HOME/fleet-state"
   export PATH="/absolute/path/to/SKILL_DIR/scripts:$PATH"
   ```

   Replace `/absolute/path/to/SKILL_DIR` with the real folder, for example `$HOME/code/my-app/.claude/skills/orchestrate` or `$HOME/.claude/skills/orchestrate`.

   Use PATH rather than an alias: Claude's Bash tool inherits PATH from the shell that started `claude`, but not your aliases. You can also set `FLEET_ROOT` in the `env` key of `.claude/settings.json`.

4. **Let Claude Code read the state repo.** The skill expects both the code folder and `$FLEET_ROOT` to be working directories. Run `/add-dir ~/fleet-state` in the session, or add it once to `permissions.additionalDirectories` in `.claude/settings.json`.

5. **Your name (optional).** `export FLEET_PERSON=<your id>` labels your claims. Without it you show as `unknown`, which only matters when several people share one state repo.

6. **A remote for the state repo (optional).** `git -C ~/fleet-state remote add origin <url> && git -C ~/fleet-state push -u origin HEAD`. With a remote, every registry write is a push, and the push is the lock across machines and accounts. Without one, writes stay local and each one prints `warning: no remote configured; committed locally only`.

7. **A repo overlay (optional).** `<repo>/.claude/orchestrate.md` is free-form text the orchestrator reads first. Use it for the repo's profile, merge mode, verify commands, hot files and worktree root:

   ```markdown
   # orchestrate overlay
   Profile: lean
   Merge: each lane opens a PR; merge with `gh pr merge --squash` at green CI.
   Verify: `npm test`, `npm run lint`
   Hot files: `package.json`, `src/routes.ts` (one writer per wave)
   Worktree root: ../.worktrees
   ```

8. **Hooks (optional).** With these, Claude Code shows open waves and other sessions' claims at start, refreshes your claims, and warns before you edit a file someone else holds. Add to `.claude/settings.json` (for a user install, replace `$CLAUDE_PROJECT_DIR/.claude` with `$HOME/.claude`):

   ```json
   {
     "hooks": {
       "SessionStart": [{"matcher": "startup|resume|clear|compact", "hooks": [{"type": "command", "command": "python3 \"$CLAUDE_PROJECT_DIR/.claude/skills/orchestrate/scripts/fleet\" hook session-start"}]}],
       "UserPromptSubmit": [{"hooks": [{"type": "command", "command": "python3 \"$CLAUDE_PROJECT_DIR/.claude/skills/orchestrate/scripts/fleet\" hook prompt"}]}],
       "PreToolUse": [{"matcher": "Edit|Write|MultiEdit|NotebookEdit|Bash", "hooks": [{"type": "command", "command": "python3 \"$CLAUDE_PROJECT_DIR/.claude/skills/orchestrate/scripts/fleet\" hook pre-tool"}]}]
     }
   }
   ```

   Hooks exit 0 and print nothing when no state repo resolves. Without hooks, the orchestrator runs `fleet status` at start and `fleet heartbeat` while it holds claims.

9. **Linear (optional).** Waves work without it: the wave is tracked in `plan.md`, `state.md` and the lane reports. To mirror waves into Linear, create a personal API key in Linear's settings and store it:

   ```bash
   # macOS: in the keychain (prompts for the key)
   security add-generic-password -s fleet-linear -a <workspace> -w
   # Linux, or anywhere: in the environment
   export LINEAR_API_KEY=<key>
   ```

   Then add a `## Linear` section to the overlay (`references/linear.md` has its format) and ask Claude to "orchestrate linear setup". The CLI behind it is `fleet linear setup <overlay>`, then `fleet linear plan` and `fleet linear apply`.

10. **Model for unpinned agents (optional).** `export CLAUDE_CODE_SUBAGENT_MODEL=sonnet` keeps built-in agents such as `Explore` off the orchestrator's model. Without it, the orchestrator passes `model: sonnet` itself.

11. **Connectors (optional).** Some roles use a connector when one is present: `researcher` uses Context7 for library docs, `tracker-writer` uses the Linear connector, `ui-reviewer` uses Claude in Chrome to look at pages. Without them, those roles fall back to web search, `fleet linear`, or the implementer's screenshots.

## Worked example

A tiny `lean` wave on a throwaway repo: two lanes, each writing one doc file. Steps 1 to 6 run locally and cost nothing. Step 7 runs Claude and uses tokens.

The output below was recorded on macOS with Python 3.9; `<host>` is your short hostname and `<demo>` the expanded `$DEMO`.

**1. A throwaway repo with the skill installed.**

```bash
export DEMO=~/orchestrate-demo
mkdir -p $DEMO/demo-repo && cd $DEMO/demo-repo
git init -q && git commit -q --allow-empty -m init
npx -y skills add francescofioredev/agent-skills --skill orchestrate -a claude-code -y
python3 .claude/skills/orchestrate/scripts/sync-agents --dest .claude/agents
```

```
write	.claude/agents/code-reviewer.md
…
write	.claude/agents/verifier.md
```

**2. A state repo, on PATH for this shell.**

```bash
export PATH="$DEMO/demo-repo/.claude/skills/orchestrate/scripts:$PATH"
fleet init $DEMO/fleet-state
export FLEET_ROOT=$DEMO/fleet-state
fleet whoami --as lead
```

```
<demo>/fleet-state
created	AGENTS.md
created	.gitignore
created	registry/owners.json
…
session	<host>/cli/default/lead
person	unknown
```

The session id is `<host>/<tool>/<account>/<name>`. `<tool>` is `cli` in a plain shell and `claude` when you run these commands from inside Claude Code; the outputs below use `cli`.

**3. Open a wave.** `fleet wave new <program> <slug>` creates the next numbered wave dir and prints its path. A *program* is any name that groups waves; here, `demo`.

```bash
W=$(fleet wave new demo docs)
echo $W
ls $W $W/briefs
```

```
warning: numbering from the local tree
warning: no remote configured; committed locally only
<demo>/fleet-state/programs/demo/waves/01-docs
briefs  contracts  handoff  plan.md  reports  scratch  state.md
_common.md  _lane.md
```

The warnings are expected without a remote.

**4. Write the plan and the briefs.** Fill `$W/plan.md` (goal, lanes, merge authority) and `$W/briefs/_common.md`, then one brief per lane from the template:

```bash
cp $W/briefs/_lane.md $W/briefs/install.md
cp $W/briefs/_lane.md $W/briefs/usage.md
```

In each, set *Owns* (`docs/install.md` or `docs/usage.md`), *Verify* (`test -s docs/<file>`) and *Done when*. In a real wave the orchestrator writes these files for you.

**5. Claim the lanes' areas and record a decision.** An area is `<repo>` or `<repo>:<path>`. Overlapping claims by another session fail with exit 2.

```bash
fleet claim demo-repo:docs/install.md --as lane-a --program demo --note "wave 01 lane a"
fleet claim demo-repo:docs/usage.md --as lane-b --program demo --note "wave 01 lane b"
fleet claim demo-repo:docs --as lane-c --program demo; echo "exit $?"
fleet owners
fleet decide demo --as lead -m "Docs live under docs/, one file per lane"
fleet checkpoint demo -m "Launch wave 01"
```

```
claimed	demo-repo:docs/install.md	<host>/cli/default/lane-a
claimed	demo-repo:docs/usage.md	<host>/cli/default/lane-b
fleet: demo-repo:docs/install.md is owned by <host>/cli/default/lane-a (heartbeat …, note: wave 01 lane a)
exit 2
demo-repo:docs/install.md	<host>/cli/default/lane-a	demo	…	live	wave 01 lane a
demo-repo:docs/usage.md	<host>/cli/default/lane-b	demo	…	live	wave 01 lane b
- <date> · <host>/cli/default/lead · Docs live under docs/, one file per lane
committed
```

Each write also prints `warning: no remote configured; committed locally only`.

**6. Close the wave.** Mark `state.md` closed, release the claims, checkpoint, and read the log:

```bash
perl -pi -e 's/^Status: open.*/Status: closed '"$(date +%F)"'/' $W/state.md
fleet release demo-repo:docs/install.md --as lane-a
fleet release demo-repo:docs/usage.md --as lane-b
fleet checkpoint demo -m "Close wave 01"
fleet log demo --tail 10
fleet status --as lead
```

```
released	demo-repo:docs/install.md
released	demo-repo:docs/usage.md
committed
<time>	unknown	-	wave new 01-docs
<time>	unknown	lane-a	claimed demo-repo:docs/install.md
…
<time>	unknown	-	checkpoint: Close wave 01
```

`fleet status` ends by listing the commits not pushed, since there is no remote.

**7. Let Claude run a wave (uses tokens).** Add an overlay so lanes merge locally, since this repo has no remote or CI:

```bash
mkdir -p .claude && cat > .claude/orchestrate.md <<'EOF'
# orchestrate overlay
Profile: lean
Merge: local. Each lane works on a branch in its own worktree and merges into main with `git merge --ff-only` once Verify passes. No PRs, no CI.
Worktree root: ../.worktrees
EOF
git add -A && git commit -qm "Add skill and overlay"
claude --add-dir $DEMO/fleet-state
```

Then, in Claude Code:

```
/orchestrate Write docs/install.md and docs/usage.md for this repo in parallel, one lane each. Profile lean, program demo.
```

The orchestrator asks its Gate 0 questions (profile, models, merge authority), opens wave `02-…`, writes the briefs, launches two implementer lanes, and reports each lane's ready line. Answer "Claude merges" to let the lanes merge into `main`. Afterwards `fleet log demo --tail 20` shows the wave, and `git log --oneline` in `demo-repo` shows the two merges.

Remove the demo with `rm -rf $DEMO`.

## Costs and external services

- **Tokens.** Every spawned agent costs about 30k tokens before it does any work, and the orchestrator re-reads its context every turn. A two-lane `lean` wave is a few spawns; a `full` wave adds a deep review per PR. This is the main cost.
- **npm registry.** `npx skills` downloads the installer and fetches this repo from GitHub. Nothing else in the skill uses npm.
- **Git remote (optional).** `fleet` pulls and pushes the state repo only when it has a remote.
- **GitHub (optional).** Lanes use `gh` for PRs and CI when the repo is on GitHub. CI minutes are yours. At session start, the hook runs `gh search prs` only when `people.json` in the state repo names an org.
- **Linear API (optional).** Only `fleet linear` calls it, and only with a key.

`fleet` makes no other network calls and sends no telemetry.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `npx skills add` installs nothing, or Claude Code does not list the skill | Run `npx skills add francescofioredev/agent-skills --list` to see what the repo offers. Check `.claude/skills/orchestrate/SKILL.md` exists (or `~/.claude/skills/…` with `-g`), then start a new Claude Code session. |
| `fleet: command not found` | `scripts/` is not on PATH in this shell. Run `python3 $SKILL_DIR/scripts/fleet …`, or fix PATH and restart `claude` from that shell. |
| `fleet: no state repo found: set FLEET_ROOT or FLEET_WORKSPACE` (exit 3) | No state repo resolved. `fleet` tries, in order: `$FLEET_ROOT`; `$FLEET_WORKSPACE/fleet` when the current directory is inside `$FLEET_WORKSPACE`; a folder named `fleet` holding `registry/owners.json` in the current directory or any parent. Export `FLEET_ROOT`, or run `fleet init <path>` first. |
| `fleet` acts on a state repo you did not expect | The parent-folder lookup above found a `fleet/` folder, for example `~/fleet` when you work under `~`. Set `FLEET_ROOT` to pin it. |
| `fleet: refusing to overwrite in <path>: <file>` (exit 2) | `fleet init` found a file it would write that already differs. Pick an empty path, or keep the existing state repo. |
| `skip <file> not generated by sync-agents; use --force` (exit 1) | An agent with that name exists and its last line is not the sync-agents marker: either you wrote it, or you edited a generated one at the end. The other agents are still written. Rename yours, or pass `--force` to replace it. |
| `warning: no remote configured; committed locally only` | Expected without a remote. Add one to share state across machines. |
| `warning: numbering from the local tree` | Wave numbers came from the local tree because there is no remote to sync first. Harmless on one machine. |
| `fleet: you are unknown` at session start | `FLEET_PERSON` is unset. Set it, or ignore it when you work alone. |
| `fleet: <area> is owned by <session> …` (exit 2) | Another session holds an overlapping area. Wait, ask that session to `fleet release`, or, if its heartbeat is older than 12 h, take it with `--steal`. |
| `fleet linear` fails with no key | Store the key in the keychain or set `LINEAR_API_KEY` (Configuration, step 9). Waves do not need Linear. |
| The orchestrator cannot read wave files | `$FLEET_ROOT` is not a working directory. Run `/add-dir <path>` (Configuration, step 4). |

Exit codes: `0` ok, `2` conflict, `3` usage, `4` git failure, and `5` for a Linear API error. `references/protocol.md` lists every command.

## Update and uninstall

Update, then refresh the agents and check they match:

```bash
npx skills update orchestrate          # add -g for a user install
python3 $SKILL_DIR/scripts/sync-agents --dest .claude/agents
python3 $SKILL_DIR/scripts/sync-agents --dest .claude/agents --check
```

If `npx skills update` prints `No installed skills found matching: orchestrate` (it can, for example after an install from a local path), rerun the install command from Install; it overwrites the skill in place. `sync-agents` prints `write <file>` for each agent it changed and `unchanged <file>` for the rest; `--check` exits 1 if any agent is stale. Your state repo is not touched by an update.

Uninstall:

```bash
npx skills remove orchestrate -a claude-code -y      # add -g for a user install
grep -l "generated by the orchestrate skill's sync-agents" .claude/agents/*.md | xargs rm -f
```

`remove` deletes the skill folder but leaves its entry in `skills-lock.json` and an empty `.claude/skills/`; the `grep` line may leave `.claude/agents/` empty too. Delete the entry (or the whole file if it lists no other skill) and the empty folders by hand. Then remove the hooks and `FLEET_ROOT`/PATH lines you added, and delete the state repo if you no longer want its history.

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

Lanes compact at 150k and never wait on CI; the orchestrator runs on Opus and hands off at 150k. Lane worktrees live under a worktree root outside the repo. Whoever merges a lane removes its worktree. A wave is `open`, `paused` or `closed`; closing it removes clean worktrees and tool caches.

## In practice

- **Developer tool, Oct 2026.** Six PRs merged by the lead in one morning, with a verifier pass after each. The acceptance run copied 3,239 files with 0 failed.
- **Agent project, Oct-Nov 2026.** One wave produced 40 lane reports; work packages merged at a green local check because CI minutes were limited.
- **Product repo, Nov 2026.** Nine PRs merged, one flake fixed, one ADR written; an experiment cost about $5 of a $9 budget.
- **Website launch, Nov 2026.** Two lanes, production live, 26 of 26 checks passing.

The `skills/orchestrate/` folder is generated from a private source repo; changes made there are overwritten on the next publish. This page is written by hand.
