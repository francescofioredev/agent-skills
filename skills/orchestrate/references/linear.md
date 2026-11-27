# Linear

How orchestrate tracks work in Linear: the object model, who writes what, the `## Linear` overlay section, the manifest the CLI applies, and the setup and backfill procedures. `fleet linear` below means the CLI.

## Object model

| Linear | Holds | Lifetime |
|---|---|---|
| Workspace | one owner's work; a client's own workspace stays separate | years |
| Team | one per client, so its key is the issue prefix (`BKR-12`), plus one for the studio's own work; a client can be a guest of its own team only; never one per project | years |
| Initiative | one client or product; gathers one or more fleet programs | as long as the client |
| Project | one deliverable with an end: "Brand", "Site", "Back office" | weeks to months |
| Milestone | a phase inside a project (design, build, launch), declared in `Phases:`; optional | weeks |
| Issue | one lane of a new wave; in a backfill, one closed wave | days |
| Sub-issue | only when one lane's issue splits into several PRs | days |

A wave is not a Linear object. It stays in fleet; its issues carry the wave in their description.

Statuses are the team defaults: Backlog, Todo, In Progress, In Review, Done, Canceled. There is no Blocked status: use the `blocked` label and a blocked-by relation.

## Workspace standard

Every workspace and every team follows this checklist. Claude applies it: once per workspace, and again for each new client team. It checks what already exists first and never duplicates. Items the API refuses become steps for the user in the Linear settings.

Workspace, once:
- Labels, workspace-level: group `Type`, one per issue: `feature`, `bug`, `improvement`, `design`, `docs`, `ops`, `research`. Linear's default `Feature`, `Bug` and `Improvement` are moved into the group and lowercased, never duplicated. Top level: `decision` (a tier-A question for the user), `human` (a human-only step), `blocked`, `backfill`. No other label groups: projects cover the kind of work.
- Project statuses: the defaults plus `Paused` (in the In Progress group; the UI has no paused group). The API refuses to create it: Settings → Projects → Statuses.
- Branch format without the username, `<identifier>-<title>`: Settings → Integrations → GitHub → Branch format.
- Issue templates, workspace-level: Decision (context, options with consequences, recommendation, already built on it), Human step (command, why, done when), Lane (goal, owns, verify, done when).
- Shared views: Needs me (labels `decision` or `human`, state not completed or canceled), In flight (In Progress or In Review).
- Initiatives and project updates enabled: Settings → Features.
- The GitHub integration installed for the client repos' organization.

Each team:
- One team per client; its key is the issue prefix (`BKR`, `ACME`, `WKS`). The studio's own work goes in the studio team (`STU`).
- Cycles off, estimates off, triage off, auto-archive 6 months, auto-close off (`autoClosePeriod: null`), so open decisions never close by themselves.
- Statuses stay the defaults.

Priority: Urgent = production broken; High = this week; Medium = this wave; Low = someday.

## Who writes what

| Writer | Writes | When |
|---|---|---|
| Implementer | nothing; its branch uses the issue's branch name, so the GitHub integration links the PR and moves the status | — |
| Orchestrator | through `fleet linear update`, one project update (health and 3–5 lines: merged, next, waiting on the user); through `fleet linear ask`, a `decision` issue per tier-A question and a `human` issue per human-only step | wave end; when the question or step arises |
| `fleet linear apply` | everything in a manifest: setup, backfill, and, through `fleet linear wave`, a new wave's lane issues | setup, backfill, launch |
| `tracker-writer` | approved one-off writes the manifest does not cover | rarely |

No progress comments and no per-lane comments. Linear never holds agent ids, worktree paths or fleet state; `state.md` holds issue keys.

## The `## Linear` section

What must exist lives in a `## Linear` section of the repo overlay (`<repo>/.claude/orchestrate.md`), or of `programs/<program>/README.md` in fleet when the program has no repo. What exists already lives in `registry/linear.json`. Declare each initiative once, in its main repo's overlay.

```markdown
## Linear

- Tracker: linear
- Workspace: studio
- Team: ACME
- Initiative: Acme
- Programs: acme, acme-shop
- Projects:
  - Brand: acme 01-04
  - Site: acme-shop 04, 05, 07-09, 11, 15, 16, 19, 20, 22
  - Back office: acme-shop 10, 12, 13, 16.1, 17, 21
  - Planned later: (none)
- Phases:
  - Site: design, build, launch
- Labels: (none)
- New waves: the orchestrator names the project at Gate 0.
```

- `Tracker`: `linear`, `github` or `none`. With `github` or `none`, the `linear` commands skip the repo.
- `Workspace`: the registry key and the Keychain account of the API key.
- `Programs`: the fleet programs the initiative gathers; defaults to the program whose overlay it is.
- `Projects`: one bullet per project, `<name>: <refs>`. Refs are `<program> <waves>` groups separated by `;`; the program may be left out when `Programs` names one. Waves are numbers (`04`, `16.1`) and ranges (`07-09`). `(none)` declares a project with no waves yet.
- `Phases`: optional, one bullet per project, `<project name>: <phase>, <phase>`. Each phase becomes a milestone of that project, ordered as written. Without it projects have no milestones.
- `Labels`: extra labels beyond the defaults, comma-separated.
- `New waves`: free text for the orchestrator.

## Manifest

The only input of `fleet linear plan` and `fleet linear apply`: one JSON file, written by a harvest lane, by `fleet linear setup`, or by the orchestrator at launch.

```json
{
  "version": 1,
  "workspace": "studio",
  "team": "BKR",
  "labels": [{"name": "backfill"}, {"name": "design", "group": "Type"}],
  "initiatives": [
    {"ref": "bakery", "name": "Bakery", "status": "Active", "description": "…"}
  ],
  "projects": [
    {"ref": "bakery/brand", "name": "Brand", "initiative": "bakery",
     "status": "completed", "startDate": "2026-10-20", "targetDate": "2026-11-05", "description": "…",
     "waves": ["bakery/02", "bakery/05"]}
  ],
  "milestones": [
    {"ref": "bakery/brand/design", "project": "bakery/brand", "name": "design", "sortOrder": 1,
     "description": "…", "targetDate": null}
  ],
  "issues": [
    {"ref": "bakery/05-brand-v3", "project": "bakery/brand", "milestone": "bakery/brand/design",
     "title": "W05 · Brand v3", "state": "Done", "labels": ["backfill", "design"],
     "assignee": null, "createdAt": "2026-10-28T09:00:00Z", "completedAt": "2026-11-02T18:00:00Z",
     "description": "…", "links": [{"url": "https://github.com/org/repo/pull/12", "title": "PR #12 · Brand tokens"}]}
  ],
  "updates": [
    {"ref": "bakery/site@2026-11-26", "project": "bakery/site", "health": "onTrack", "body": "…"}
  ]
}
```

- `ref` is the stable key. A backfilled wave is `<program>/<wave dir name>`; a leftover is `<program>/<wave dir name>/<slug>`; a project is `<initiative ref>/<slug>`; a lane issue is `<program>/<wave dir name>/<lane>`.
- `project.status`: `backlog`, `planned`, `started`, `paused`, `completed`, `canceled`. `initiative.status`: `Planned`, `Active`, `Completed`. `health`: `onTrack`, `atRisk`, `offTrack`.
- A milestone ref is `<project ref>/<phase slug>`. Milestones are matched in Linear by project and name, so a project known under two refs never gets a second one. `issue.milestone` names one of the same project; an issue whose `project` changed is moved.
- `project.waves` lists the waves the project gathers, as `<program>/<wave number>`; `fleet linear setup` writes it from `Projects`.
- `issue.state` is a team status name. `assignee` is `null` (unassign) or `"me"`. `labels` name labels from the defaults or the manifest.
- Dates are ISO 8601. Where the API refuses a date field, apply keeps the date in the description only.

Backfill issue description, in this order (short, pointers not copies):

```markdown
<the wave goal in one or two lines>

Outcome: <what shipped or was decided, one to three lines>
Closed: 2026-11-17 · profile lean · lanes: tax-portal, alloggiati, istat-spot, pay-msg
Decisions: <one line each, from decisions.md, or "none">
Left open: <titles of the leftover issues, or "nothing">

+++ Agent notes

fleet: programs/<program>/waves/<wave dir>
reports: <repo-relative paths or GitHub URLs>

+++
```

Leftovers (a pending commit, an approval not given, a human-only step not done) become their own issues: state `Todo`, assignee `"me"`, label `human` or `decision`, same project, description citing the wave.

## Registry

`registry/linear.json`, written only by the CLI, after each successful write so a crash never duplicates:

```json
{"workspaces": {"studio": {
  "team": {"key": "BKR", "id": "…"},
  "labels": {"backfill": "…"},
  "initiatives": {"bakery": {"id": "…", "url": "…"}},
  "projects": {"bakery/brand": {"id": "…", "url": "…"}},
  "milestones": {"bakery/brand/design": {"id": "…", "project": "bakery/brand", "name": "design"}},
  "issues": {"bakery/05-brand-v3": {"id": "…", "identifier": "BKR-12", "url": "…", "branch": "…"}},
  "updates": {"bakery/site@2026-11-26": {"id": "…"}}}}}
```

## CLI

- `fleet linear setup <overlay-or-readme> [-o <manifest>]`: parses the `## Linear` section into a manifest with the labels, the initiative and its projects (no issues), and prints it or writes it to `-o`.
- `fleet linear plan <manifest>`: dry run. Validates the manifest and prints the tree with `create`, `update` or `keep` per item. With an API key it also looks up existing objects by name so nothing is created twice.
- `fleet linear apply <manifest> [--yes]`: makes the writes in dependency order (team, labels, initiative, projects, milestones, issues, links, updates) and records each in the registry. Creates what is missing; updates title, description, state, status and labels of what the registry knows; never deletes. Asks before writing unless `--yes`.
- `fleet linear status [<workspace>]`: counts per kind from the registry.
- `fleet linear metrics <workspace> [--team <KEY>]… [--since YYYY-MM-DD] [--json]`: read-only delivery metrics per team, project and phase: issue counts by state, phase start, end and gate wait, weekly throughput, cycle and lead time (median, p85), open gates, and the `decision`/`human` issues waiting on you. Never writes Linear or the registry.
- `fleet linear wave|ask|update|close <wave dir> …`: the wave steps, see New waves.
- `fleet linear start <wave dir> [<lane>…]` and `fleet linear done <wave dir> <lane>… [--canceled]`: move lane issues to In Progress, or to Done or Canceled. Status only; each takes `--dry-run`, reads the live state, and never moves an issue backwards (an issue already further along is reported as `keep`).

The API key comes from the macOS Keychain entry of the manifest's workspace (`security find-generic-password -s fleet-linear -a <workspace> -w`), else `LINEAR_API_KEY`, which may belong to another workspace. It is never printed, logged or written to a file. Store it once with `security add-generic-password -s fleet-linear -a <workspace> -w`.

## Setup

For a new client: create its team (key from the user), apply the Each team part of the Workspace standard, then:

`orchestrate linear setup <repo or program>`:

1. Read or write the `## Linear` section (propose it from the program's waves when missing; the user approves).
2. `fleet linear setup <file> -o <wave dir>/scratch/setup.json`, `fleet linear plan`, show the tree, `fleet linear apply` on the user's go.

## Backfill

`orchestrate linear backfill <program…>` runs as a lean wave:

1. **Harvest**, one Sonnet lane per initiative, read-only: the program's `waves/*/plan.md`, `state.md`, `synthesis.md`, reports, `decisions.md`, `activity.log` and handoffs; `gh pr list --state all` on each repo the program names, matched to waves by branch, PR numbers cited in `state.md` and dates; the repo's `docs/`. It writes `reports/<lane>.manifest.json`, `reports/<lane>.linear.md` (the proposed `## Linear` section) and its report.
2. **Review**: `fleet linear plan` on each manifest; show the user the tree. Project grouping and leftovers are tier A.
3. **Apply**: `fleet linear apply`.
4. **Record**: the approved `## Linear` section goes into the repo overlay through the repo's own merge rules, or into the program README.

One issue per wave, never per lane, and nothing below that. Waves still open become `In Progress` issues.

## New waves

`plan.md` names the project on a `Linear: <project ref>` line (`<workspace>/<project ref>` when the ref is in two workspaces; `none` to skip), and the phase on a `Phase: <phase>` line under it (`none` or no line: no milestone). The phase must be a milestone the registry knows, from `Phases:` through setup and apply; otherwise `wave` and `ask` stop and say which to run. The commands below build manifests and run them through plan/apply, so nothing is hand-written and a rerun never duplicates. `wave`, `ask` and `update` take `--dry-run`.

- **As soon as the user approves the wave table**, even when the launch comes later: `fleet linear wave <wave dir>`. One issue per lane of the wave table (ref `<program>/<wave dir>/<lane>`, title `W<NN> · <lane>: <goal>`, Type label from the role, Todo, no assignee, in the `Phase:` milestone). A rerun keeps issues already created where they are. It writes the `## Linear` block (`lane · issue · branch`) into `state.md` and an `Issue: <KEY> · branch: <branch>` line at the top of each brief. Rerun it after adding a lane.
- **Once the lanes are launched**: `fleet linear start <wave dir> [<lane>…]`. Moves the lane issues (every lane in the `state.md` `## Linear` block when none is named) to In Progress. The GitHub integration only moves an issue once a PR is attached, so without this a lane stays Todo until its PR opens. An issue already In Review, Done or Canceled is left alone.
- **When a tier-A question or a human-only step arises**: `fleet linear ask <wave dir> --decision|--human "<title>" [-m <body> | --body-file <path>]`. One issue labelled `decision` or `human`, in the wave's project and phase, citing the wave; it prints the key and URL. `--assignee me|none|<name>` picks who gets it (default you). A phase gate is `--decision "Gate · <phase>: <question>"` assigned to its decider. Without a body it uses the Decision (context, options, recommendation, consequences) or Human step (command, why, done when) skeleton.
- **At wave end**: `fleet linear update <wave dir> --health on-track|at-risk|off-track -m <3–5 lines>`. One project update per wave; a rerun edits it.
- **A lane that ends without a PR** (design, research, harvest): `fleet linear done <wave dir> <lane>… [--canceled]`. Moves the issue to Done, or Canceled. A PR lane is moved by the GitHub integration.
- **Before marking the wave closed**: `fleet linear close <wave dir>`. Changes nothing; exit `4` lists the lane issues not Done or Canceled, exit `0` when all are.
