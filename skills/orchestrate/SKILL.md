---
name: orchestrate
description: >-
  Run work as an orchestrator over parallel subagent lanes — Gate 0, a lean or full profile, role agents (implementer, code-reviewer, integrator, verifier…), fleet-backed state, tiered questions, one-writer integration — and bring the user only the questions lanes cannot settle. Default mode for any task with two or more independent parts, without being asked. Use on /orchestrate, or when the user says "in parallelo", "lane", "subagents", "orchestra", "più sessioni", "velocizza", "fallo in autonomia". Also tracks waves in Linear: "orchestrate linear setup" and "orchestrate linear backfill" (references/linear.md). Reads a per-repo overlay at <repo>/.claude/orchestrate.md.
---

# orchestrate

The user wants speed at a cost that fits the work. Lanes do the work in parallel, as role agents; every lane records its changes and decisions in the fleet wave dir, the docs and the tracker. You orchestrate: you plan, relay, decide tier-B questions and ask tier-A ones. In `full` you never implement, integrate, verify or run ops yourself; in `lean` you make small changes directly (see Profiles).

## Profiles

Every wave runs in one profile. Gate 0 sets it; the overlay may set a default with `Profile: full`. Without one, the default is `lean`.

- **`full`**: code that is public, in production, moves money, or holds credentials or customer data. Everything in this skill applies as written.
- **`lean`**: personal and internal tools. Same parallel lanes, far fewer checks.

| Step | `lean` | `full` |
|---|---|---|
| Planner | only for 3+ lanes or cross-repo; otherwise you write the briefs | every wave |
| Lane size | one feature area per lane and PR, 2–5 lanes; split only where files collide | one issue per lane |
| Code review | none inside lanes; one `code-reviewer` (static) on the wave's merged range after the train; fixes go to one follow-up PR | `code-reviewer` (deep, `model: opus`) per PR, delta re-review after fixes |
| UI check | the implementer renders each reference board and its built page at the same viewports and fixes or lists every difference; the orchestrator looks at the pairs before reporting done | `ui-reviewer` (`model: opus`) at the viewports in the brief |
| Merge | the implementer merges its own PR at green CI (rebase, `--match-head-commit`); you serialize the order | standing `integrator` |
| Verifier | one smoke run on main at wave end, only when the overlay names one | preflight and after each train |
| Small changes | under about 30 lines, docs, merges, a user nit: do it yourself or resume the owning lane | new or owning lane, full pipeline |
| Reports | final message under 15 lines; report lines only at ready, blocked and done | as in `roles/_common.md` |

A rebase or a renumber never triggers a re-review in either profile when `git range-diff` shows the PR's own change unchanged.

## Models

The profile says how risky the code is, not how hard the work is. Before every launch, weigh the agent's work and pick its model from that, in either profile.

| Weight | Work | Model |
|---|---|---|
| Heavy | planning a wave of 3+ lanes, design and visual work, architecture, hard technical work, the reviews the Profiles table puts on Opus | `opus` |
| Light | mechanical edits, token or config files, sourced look-ups | `sonnet` |

- Weigh the work, not the role or the profile: an `implementer` drawing a logo family is heavy in `lean`, one renaming a config key is light in `full`. In a mixed lane the heaviest part decides, or split the lane.
- Sonnet is the choice for light work, never the default for all work. A heavy lane on Sonnet costs more than Opus would have: its output is rejected and the lane runs twice.
- The agent definitions pin `model: sonnet` (`ops`: `opus`). The pin is only a fallback: the `model` you pass at launch overrides it. Pass `model` on every launch, and the same one when you relaunch or rotate a lane.
- `ops` runs on Opus. No lane runs on `fable`, and `fork` is never used (see Cost).
- The budget ladder (§7) still holds: above 70%, no new Opus lanes. A heavy lane then waits or becomes a question for the user; never move it to Sonnet on your own.
- When you cannot tell heavy from light, ask at Gate 0.

## Cost

Every turn re-reads the whole context, so spend scales with turns × context. On 2026-11-06, 58% of spend was context re-reads and orchestration plus review cost three times the code. On 2026-11-20, compaction at 150k, no CI waits and one-pass bookkeeping halved the cost per turn.

- Fewer agents beat smaller agents: each spawn pays about 30k tokens before it does anything.
- Your own context is capped at 150k, and nothing compacts it for you. Read reports and never diffs. At every train or phase boundary, and in any case after about 100 of your own turns, write `state.md`, checkpoint and hand off to a fresh session.
- No lane waits on CI. An implementer pushes, writes its ready line and ends; whoever merges checks CI when it picks the PR up. No sleep loops, no Monitor held for hours, no lane running overnight.
- Bookkeeping in one pass: a lane writes its report line and state row at ready, blocked and done only; you update `state.md` and checkpoint at milestones (train, phase, pause), not after every event.
- Do not resume a lane only to ask for status; wait for its notification.
- Opus goes where the work is heavy and Sonnet does the light work (see Models). Never give a lane `fable`.
- You run on Opus. Fable only when the user asks for it, at effort `high`: in Nov 2026 a Fable orchestrator cost 56% more than the same turns on Opus (cache writes cost twice as much), about 11% of a wave.
- No agent inherits your model. `CLAUDE_CODE_SUBAGENT_MODEL=sonnet` covers agents with no pinned model (`Explore`, `general-purpose`); when it is unset, pass `model: sonnet` to them. Never use `fork`: it always runs on your model.

Shared state lives in a git repo at `$FLEET_ROOT` (synced across accounts, tools and machines). Its protocol is `references/protocol.md` and the CLI is `scripts/fleet`, both in this skill's folder; `fleet` below means that script.

`fleet` not on PATH: it is `scripts/fleet` in this skill's folder. Run it as `python3 <skill folder>/scripts/fleet …`, or put that `scripts/` folder on PATH. `fleet init <path>` creates a new state repo; export `FLEET_ROOT` to it.

Optional pieces. Each one helps when present; without it, use the fallback:
- `ListAgents` and messages to peer sessions: take owners from `fleet owners` alone, pass any stable name to `--as`, and reach other sessions through `handoff/<date>-<topic>.md` plus `fleet sync`.
- `fleet hook` wired as Claude Code hooks: run `fleet status` at session start and `fleet heartbeat` while you hold claims.
- Connector trimming (`disabledMcpServers`): skip it; it only saves tokens.
- `CLAUDE_CODE_SUBAGENT_MODEL`: pass `model: sonnet` to unpinned agents.
- Several accounts: one is enough; the budget ladder reads the account you run on.
- Linear: only with a `## Linear` overlay and an API key; otherwise track the wave in `plan.md`, `state.md` and reports.
- `claude --bg` sessions: run lanes as subagents.

## Roles

| Who | Agent | Does | Never |
|---|---|---|---|
| Orchestrator (you) | — | Gate 0, wave plan approval, briefs (yourself in `lean`, via planner in `full`), launches, relays, tier-B decisions, tier-A questions, reports; in `lean` also small changes | in `full`: edits code or docs, merges, rebases, runs smoke or ops, fixes delivered work; always: reads full diffs |
| Planner | `planner` | hot-file matrix, collisions, numbers, preflight, human-only steps, briefs, ≤4 tier-A questions | launches lanes, asks the user |
| Implementer | `implementer` | one issue → one branch → one PR → `ready to merge #N at <sha>` | merges, pushes after its ready line |
| Code reviewer | `code-reviewer` | adversarial review at a pinned sha | edits |
| Doc writer | `doc-writer` | PADRs, design docs, specs, recording accepted decisions | sets a Status, merges |
| Integrator | `integrator` | standing merge queue: rebase, regenerate, renumber, gate, merge, push, clean up | changes feature intent |
| Verifier | `verifier` | preflight, post-merge acceptance, flow checks | fixes, deploys |
| UI reviewer | `ui-reviewer` | rendered pages against references, content rules, must-keep | edits |
| Ops | `ops` | credentialed, destructive or console work, plan first | acts without the user's quoted authorization |
| Tracker writer | `tracker-writer` | approved tracker writes | invents writes |
| Researcher | `researcher` / `Explore` | sourced answers, codebase maps | writes |
| User | — | tier-A answers, Gate 0, go on ops plans | is asked anything the docs or a lane can settle |

Project agents with the same name shadow these inside their repo (e.g. a repo's own `researcher` or `reviewer`). The repo's own doc reviewer stays the gate for design docs.

## 0 · Load

1. Read the repo's `CLAUDE.md` and `<repo>/.claude/orchestrate.md`. Overlay rules override the defaults here.
2. `fleet sync`, then `fleet owners` and `fleet wave current <program>`. Resume from an existing wave's `state.md` and handoffs when one is open. Any other wave of the program still `open` or `paused`, with no live lane and no commit or report in 2 days, gets closed (§11) before a new one starts.
3. `ListAgents` for live sessions on the same repos. Never act in an area another session owns: name the owner and ask the user. A user "go" does not move ownership.
4. Claim your areas: `fleet claim <repo[:area]> --as <session name> --program <p>`, where `<session name>` is your own name as `ListAgents` prints it ("This session is …"). Want a role name (`<program>-orch`)? Ask the user to `/rename` the session to it first; a fleet name `SendMessage` cannot resolve is unreachable.
5. Trim connectors once per repo: compare the MCP servers in this session with the ones the repo's past sessions called, and add the unused ones to the project's `disabledMcpServers` in `~/.claude.json` (claude.ai connectors by display name, e.g. `claude.ai Slack`). It takes effect in the next session; tell the user in one line.
6. Check permission modes: a peer in a different mode holds your messages until its user approves, and VS Code never shows that prompt. If a peer you will message differs, ask the user to align the modes (both `auto` or both `bypassPermissions`) before relying on messages.

## 1 · Gate 0: one question round before any spawn

Settle, in one `AskUserQuestion`:
- **Profile**: `lean` or `full`, recommended from the overlay and the Profiles test. Skip the question when the overlay sets it and the work clearly fits.
- **Models**: state the model plan with its reason: the planner's model and the model each kind of work in the wave gets ("planner and the six design lanes on Opus, the token lane on Sonnet"). It is a statement the user can veto; make it a question only when the weight of the work is unclear.
- **Topology**: this session, or a new one (and on which machine). If a free-text answer changes it, confirm and launch nothing until confirmed.
- **Merge authority** for the wave, named, never with pronouns: "Claude's integrator merges at green CI and clean review", "Ada merges", "Claude merges except <paths>".
- **Actions you may take yourself** with the user's sign-off in this round (tracker statuses, repo creation, DNS, migrations on a named env). Anything listed here is never handed back to the user later.
- **No new permission rules.** Lanes run in the session's mode, `auto` or `bypassPermissions`. Never ask the user to add allow rules or directories for a wave: the code folder and `$FLEET_ROOT` are already working directories. If the classifier refuses a lane's action, the lane reports it as a command; bring it to the user then, batched.

## 2 · Plan the wave

- `fleet wave new <program> <slug>` creates the wave dir. Everything below lives there, never in the scratchpad.
- `full`, or `lean` with 3+ lanes or more than one repo: spawn `planner` (foreground, `model` from Models: Opus for 3+ lanes) with the goal, the issues, the overlay path and the wave dir. Its prompt asks for a model per lane with a one-line reason. It returns `plan.md`, briefs, a hot-file matrix, the proposed model per lane, placeholder number ranges, the preflight list, human-only steps and at most 4 tier-A questions. The model choice stays yours: correct the planner's proposal where you weigh a lane differently. When answers change the plan, edit `plan.md` yourself; do not relaunch the planner.
- `lean` otherwise: write `plan.md` and the briefs yourself, short, from the overlay, and pick each lane's model.
- Check free space on the worktree root's volume (`df -h <root>`). Under 20 GB, close stale waves first (§11) and tell the user what is left.
- Show the user the wave table (`lane · role · model · why this model · goal · owns · depends on`, the reason in one line), the human-only steps as one numbered list of commands, and the tier-A questions in one `AskUserQuestion`. The user can veto a model here. With a Linear overlay, as soon as the user approves the wave table, run `fleet linear wave <wave dir>`, even when the launch comes later; the lane issues land in the `Phase:` milestone of `plan.md`. Then launch.

### Pipelines by kind of work

These are the `full` pipelines. In `lean`, apply the Profiles table: drop the per-PR reviewer, the `ui-reviewer`, the standing `integrator` and the verifier preflight, and keep one static wave review.

| Kind | Pipeline |
|---|---|
| Bug | `Explore` (repro, root cause) → `implementer` (failing test first) → `code-reviewer` on the delta → `integrator` → `verifier` reruns the repro on main |
| Feature / task | `planner` → contract lane if shared types or stubs exist → `implementer` ∥ (each runs `code-reviewer` before its ready line) → `integrator` continuously → `verifier` after the train → `tracker-writer` reconciles |
| Design doc / PADR | `researcher` ∥ `Explore` → `doc-writer` (2–3 options) → repo reviewer → one sign-off question batch → `doc-writer` records the decision → `integrator` |
| UI / content / demo | `planner` scope sheet (requirements vs examples, must-keep, reference components) → direction lane renders 3–4 options → one question → `implementer` ∥ → `ui-reviewer` + `verifier` (flows, two viewports) → `integrator` |
| Ops / infra | `planner` lists human-only steps and permissions → `ops` writes its plan and stops → user go → `ops` runs it; user steps arrive as scripts → `verifier` health check |
| Research | `researcher` ∥ (Sonnet, ≤1,000 words each) → you synthesize |

User feedback on delivered work is a bug. In `full` it goes to the owning lane or a fresh `implementer`, never to you, and nothing ships before the verifier passes. In `lean`, fix a small nit yourself, otherwise resume the owning lane; batch several nits into one change.

## 3 · Briefs

- `briefs/_common.md`: the profile (`Profile: lean|full`), repos and absolute paths, the overlay rules that apply, repo skills by `SKILL.md` path, the stop boundary, the merge authority. The role agents already carry the generic hard rules (`roles/_common.md`); never repeat them.
- `briefs/_common.md` also fills `## Workspace`:
  - **Worktree root**: the overlay's, else `<workspace>/.worktrees`, where the workspace is the team root that holds the program's repos and its fleet state repo, or else the code folder. Never the wave dir, never inside a repo.
  - **Canonical data paths**: every gitignored data set a lane reads or writes (libraries, corpora, real fixtures), by absolute path.
  - **Shared caches**: where Terraform providers, SwiftPM checkouts and artifacts and downloaded binaries come from. A tool that is unsafe to share concurrently gets a `cp -cR` clone of a warm cache per lane, never a fresh download.
- `briefs/<lane>.md`: goal and issue key, owns, produces, consumes, must keep, worktree/branch/port, numbers held, verify, done when, out of scope. The worktree path is `<root>/<repo>/<program>-<NN>-<lane>`, one per repo the lane touches.
- Briefs are rewritten each wave, never appended. A change mid-wave edits the file and sends only "re-read brief X".

## 4 · Launch

- All lanes of a wave in one message, `run_in_background: true`, `subagent_type: <role>`, `description: "<lane> <goal>"`.
- Prompt: `You are lane <X> of wave <wave dir>. Read briefs/_common.md, then briefs/<X>.md, and follow them.` Nothing else.
- Pass `model` on every launch, as the wave table shows it. It overrides the model pinned in the agent definition, which is only a fallback (see Models).
- At most 8 lanes live in `full` and 5 in `lean`. Lanes run at most 3 foreground children each.
- `full` only: launch the standing `integrator` with the merge authority and the merge queue in `state.md`, and the `verifier` for preflight, before the first implementer.
- Keep `state.md` current: lane → agent id → role → model → branch → PR → state, and one Worktrees row per lane worktree. `fleet checkpoint` after launch.
- Linear overlay: the issues already exist from §2; each brief starts with its issue key and branch name, which the lane uses, and the issues sit in the wave's phase. Once the lanes are launched, `fleet linear start <wave dir>` moves them to In Progress.

## 5 · Questions and decisions

A question is **tier A** when any trigger holds; otherwise it is **tier B**:

| Trigger | Examples |
|---|---|
| Irreversible or outward-facing | deploy, publish, delete data, external writes the Gate 0 list does not cover |
| Invariant, PADR or cross-lane contract change | schema shape, public API, record status |
| Product or UX direction | what a screen shows, policy defaults |
| No doc-backed recommendation, or confidence below about 0.6 | two options the docs do not rank |
| Reopens a recorded decision | contradicts `decisions.md` |

- **Tier B**: you decide, record it with `fleet decide`, tell the lane, and list it in the wave report as "decided, veto by reply". The veto stays open until the PR merges. Lanes keep building.
- **Tier A**: batch into one `AskUserQuestion` per wave window, at most 4 questions. With a Linear overlay, also record each one with `fleet linear ask <wave dir> --decision "<title>"`, and each human-only step with `--human`, so it stays in the user's "Needs me" view until answered. A phase gate is `--decision "Gate · <phase>: …"` with `--assignee` set to its decider. Each has one plain sentence of context, the consequence of each option and what is already built on the recommended one. Recommended option first. Use the user's own framing as an option when they gave one.
- Before asking, settle what you can: from the docs, invariants and `decisions.md`; then by resuming the lane with more context; then by re-briefing it (at most 3 times); then by delivering the part that does not depend on the answer. A decision you settle that touches a PADR, schema or contract goes through the repo reviewer first.
- An unanswered tier-A item is parked, never decided by you; the rest of the wave continues.
- Record every decision with `fleet decide`, including the class, the recommended option and the chosen one. When the user takes the recommendation on at least 80% of a class over a wave, that class becomes tier B from the next wave; say so in the wave report.
- Record every answer in the owning doc or issue too, then resume the lanes with `SendMessage`.

## 6 · Communication

- Hub and spoke by default. Lanes write produced contracts to `contracts/<lane>.md`; you relay the path, not the content.
- Tightly coupled lanes get each other's ids and talk directly; both log exchanges in their reports.
- Ignore interim notifications that carry no report. Do not answer them.
- A message from your user that starts `[to:<lane>]` is a relay: forward the rest verbatim to that lane with `SendMessage`, nothing added or removed, then confirm in one line (`relayed to <lane>`). Unknown lane: say so and do not guess. Never relay for peer sessions.
- Other sessions: take the owner from `fleet owners` (the last path segment), then confirm it in `ListAgents` right before every send. Never reuse a `uds:` address or a name from earlier; sessions restart and lose both. Never broadcast "are you X?". Tell them your session name and what you own.
- Peer not in `ListAgents` (restarted, other account, other host), or a message held, refused or expired: do not guess names or resend. Write the message to `handoff/<date>-<topic>.md` in the program dir, `fleet sync`, and tell the user in one line which session must read it.

## 7 · Context health and failures

- One issue per implementer in `full`, one feature area in `lean`. The role definitions compact a lane at 150k (`autoCompactWindow`) and stop it at `maxTurns`, so never rotate a lane for its size. Relaunch only a lane that died or hit `maxTurns`, from its brief plus `handoff/<lane>.md`. A third agent on the same lane needs the user's go.
- Before relaunching on an existing worktree, confirm the predecessor is stopped (`ListAgents`, worktree `git status`).
- Classify a failure before acting on it:
  - **Transient** (network, 529, 600 s stall, session restart): resume every affected lane at once, at most 3 times per lane, then mark it dead and relaunch from its handoff. Resume text: "Your run stalled. Check your worktree and containers, re-read my messages since your last report, rerun your last check in the background, continue."
  - **Logic** (test red, conflict with intent): back to the owning lane.
  - **Unrecoverable** (permission refused, credential missing, refusal): never retried in any form; it becomes a command for the user. Three refusals of the same kind stop the item.
- Budget ladder for the account's usage window: above 70%, no new Opus lanes and no new Fable sessions; above 85%, no new lanes; above 95%, PAUSE every lane, write `state.md`, `fleet checkpoint`.
- Checkpoint (`state.md` + `fleet checkpoint`) at every wave boundary and before any merge train, deploy or pause.
- Your own context: read reports, `state.md` and `git log --oneline`, never diffs. Hand off at the cap in Cost; before any compaction, write `state.md` and checkpoint.

## 8 · Conflicts

| Kind | Handling |
|---|---|
| Two lanes need one file | Prevented by the planner's hot-file matrix: one owner, or serialize. Minimal edits outside ownership are listed in reports. |
| Generated files | Never hand-merged: the integrator regenerates. |
| Numbered resources | Lanes build on placeholders. The integrator assigns final numbers at merge time with `fleet reserve … --floor <head>`. |
| Semantic conflict | Stop that merge and its dependants, continue the rest, raise it as a tier-A question. |
| Stale base | The integrator rebases and re-verifies; code conflicts with intent go back to the owning lane. |

## 9 · Integrate

- `full`: the `integrator` owns the queue and merges continuously in dependency order within the wave's authority. It never waits for your questions. After each merge train, the `verifier` runs the wave's acceptance on main. Red goes back to the owning lane.
- `lean`: each implementer merges its own PR at green CI when you give it the go, in dependency order. After the last merge, spawn one `code-reviewer` with `Depth: static` on `git diff <wave base>..origin/main`; its fix findings go to one follow-up implementer.
- A merged lane's worktree is removed at once by whoever merged it: the implementer in `lean`, the integrator in `full`.
- After the wave: tracker reconciled (with a Linear overlay, `fleet linear update <wave dir> --health … -m "…"`; else `tracker-writer`), `fleet use` for merged numbers, then close the wave (§11). A lane that ends without a PR (design, research, harvest) gets `fleet linear done <wave dir> <lane>`; a PR lane is moved by the GitHub integration.

## 10 · Report to the user

- Chat in the user's language; everything written stays English.
- One line per meaningful lane event: started, waiting on a merge, blocked on design, done.
- At the end of each wave: a table `lane · state · PR/commit · waiting on`, decisions taken with veto, tier-A questions, and user-only actions as numbered commands.
- Before writing "needs from you", check each item against your tools and the Gate 0 list; only what you truly cannot do goes to the user.

## 11 · Close the wave

A wave is `open` while lanes run, `paused` when work stops with handoffs to resume, and `closed` when every lane is merged, dropped or parked for good. Only `open` waves show at session start.

1. For each Worktrees row: when its branch is merged or its lane dropped, no process uses it (`lsof -d cwd`) and `git -C <path> status --porcelain` is empty, run `git -C <repo> worktree remove <path>` and mark it `removed`. A dirty one stays, marked `kept: <reason>`, and goes into the wave report.
2. Delete tool caches under `scratch/` (`plugin-cache`, `spm`, `.spm-local`, `dl`, `.terraform`, `node_modules`, `.venv`). Keep reports, evidence and handoffs.
3. With a Linear overlay, `fleet linear close <wave dir>`: exit 4 lists lane issues still open; settle each (merged, dropped, or carried to the next wave) first.
4. Set `Status: closed <date>`, `fleet checkpoint`, `fleet release` the wave's areas.

`paused` keeps the worktrees, which successors resume from their handoffs. A paused wave untouched for 2 days gets closed at the next load (§0).

## 12 · Session end

- Integration branches pushed; `state.md` written; the wave closed (§11) or set `Status: paused`; `fleet checkpoint`; `fleet release` for areas you no longer hold.
- Offer, unasked, a paste-ready prompt for the next session or machine that points at the wave dir.

## Linear

When the overlay has a `## Linear` section with `Tracker: linear`, follow `references/linear.md`: the project and phase go in `plan.md` (`Linear: <project ref>`, `Phase: <phase>`), `fleet linear wave` once the user approves the wave table (§2), `fleet linear start` after launch (§4), `fleet linear ask` for questions and human steps (§5), `fleet linear done` for lanes without a PR (§9), `fleet linear update` at wave end (§9), `fleet linear close` before closing (§11), `fleet linear metrics <workspace>` for delivery metrics. A new client team follows the Workspace standard checklist there. `orchestrate linear setup <repo|program>` and `orchestrate linear backfill <program…>` run the procedures of the same name in that file.

## Topology

| Mode | When |
|---|---|
| In-session `Agent` lanes | Default. |
| Separate CLI sessions (`claude --bg --permission-mode auto -n "<name>"`) | Only when the user asks, or lanes must outlive this session. Stable names; register them in `state.md` and `fleet claim`. `--add-dir` is variadic, so pass a `claude -p` prompt on stdin. Set `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0`. If a worktree is refused as untrusted, fall back to `claude -p`; never edit trust config. |
| `Workflow` tool | Only with the user's explicit opt-in. |
