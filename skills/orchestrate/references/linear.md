# Linear

How orchestrate tracks work in Linear: the object model, who writes what, the `## Linear` overlay section, the manifest the CLI applies, and the setup and backfill procedures. `fleet linear` below means the CLI.

## Object model

| Linear | Holds | Lifetime |
|---|---|---|
| Workspace | one owner's work; a client's own workspace stays separate | years |
| Team | a few areas with their own workflow (e.g. `STU` client work, `LAB` own products); never one per project | years |
| Initiative | one client or product; gathers one or more fleet programs | as long as the client |
| Project | one deliverable with an end: "Brand", "Site", "Back office" | weeks to months |
| Milestone | a phase inside a project, optional | weeks |
| Issue | one lane of a new wave; in a backfill, one closed wave | days |
| Sub-issue | only when one lane's issue splits into several PRs | days |

A wave is not a Linear object. It stays in fleet; its issues carry the wave in their description.

Statuses are the team defaults: Backlog, Todo, In Progress, In Review, Done, Canceled. There is no Blocked status: use the `blocked` label and a blocked-by relation.

Labels, created by `fleet linear setup`:
- group `Type`: `feature`, `bug`, `design`, `ops`, `docs`, `research`;
- `decision` (a tier-A question for the user), `human` (a human-only step), `blocked`, `backfill`.

## Who writes what

| Writer | Writes | When |
|---|---|---|
| Implementer | nothing; its branch uses the issue's branch name, so the GitHub integration links the PR and moves the status | — |
| Orchestrator | one project update (health and 3–5 lines: merged, next, waiting on the user); a `decision` issue per tier-A question; a `human` issue per human-only step | wave end; when the question or step arises |
| `fleet linear apply` | everything in a manifest: setup, backfill, a new wave's lane issues | setup, backfill, launch |
| `tracker-writer` | approved one-off writes the manifest does not cover | rarely |

No progress comments and no per-lane comments. Linear never holds agent ids, worktree paths or fleet state; `state.md` holds issue keys.

## The `## Linear` section

What must exist lives in a `## Linear` section of the repo overlay (`<repo>/.claude/orchestrate.md`), or of `programs/<program>/README.md` in fleet when the program has no repo. What exists already lives in `registry/linear.json`. Declare each initiative once, in its main repo's overlay.

```markdown
## Linear

- Tracker: linear
- Workspace: studio
- Team: STU
- Initiative: Acme
- Programs: acme, acme-shop
- Projects:
  - Brand: acme 01-04
  - Site: acme-shop 04, 05, 07-09, 11, 15, 16, 19, 20, 22
  - Back office: acme-shop 10, 12, 13, 16.1, 17, 21
  - Planned later: (none)
- Labels: (none)
- New waves: the orchestrator names the project at Gate 0.
```

- `Tracker`: `linear`, `github` or `none`. With `github` or `none`, the `linear` commands skip the repo.
- `Workspace`: the registry key and the Keychain account of the API key.
- `Programs`: the fleet programs the initiative gathers; defaults to the program whose overlay it is.
- `Projects`: one bullet per project, `<name>: <refs>`. Refs are `<program> <waves>` groups separated by `;`; the program may be left out when `Programs` names one. Waves are numbers (`04`, `16.1`) and ranges (`07-09`). `(none)` declares a project with no waves yet.
- `Labels`: extra labels beyond the defaults, comma-separated.
- `New waves`: free text for the orchestrator.

## Manifest

The only input of `fleet linear plan` and `fleet linear apply`: one JSON file, written by a harvest lane, by `fleet linear setup`, or by the orchestrator at launch.

```json
{
  "version": 1,
  "workspace": "studio",
  "team": "STU",
  "labels": [{"name": "backfill"}, {"name": "design", "group": "Type"}],
  "initiatives": [
    {"ref": "bakery", "name": "Bakery", "status": "Active", "description": "…"}
  ],
  "projects": [
    {"ref": "bakery/brand", "name": "Brand", "initiative": "bakery",
     "status": "completed", "startDate": "2026-10-20", "targetDate": "2026-11-05", "description": "…",
     "waves": ["bakery/02", "bakery/05"]}
  ],
  "issues": [
    {"ref": "bakery/05-brand-v3", "project": "bakery/brand",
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
- `project.waves` lists the waves the project gathers, as `<program>/<wave number>`; `fleet linear setup` writes it from `Projects`.
- `issue.state` is a team status name. `assignee` is `null` or `"me"`. `labels` name labels from the defaults or the manifest.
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
  "team": {"key": "STU", "id": "…"},
  "labels": {"backfill": "…"},
  "initiatives": {"bakery": {"id": "…", "url": "…"}},
  "projects": {"bakery/brand": {"id": "…", "url": "…"}},
  "issues": {"bakery/05-brand-v3": {"id": "…", "identifier": "STU-12", "url": "…", "branch": "…"}},
  "updates": {"bakery/site@2026-11-26": {"id": "…"}}}}}
```

## CLI

- `fleet linear setup <overlay-or-readme> [-o <manifest>]`: parses the `## Linear` section into a manifest with the labels, the initiative and its projects (no issues), and prints it or writes it to `-o`.
- `fleet linear plan <manifest>`: dry run. Validates the manifest and prints the tree with `create`, `update` or `keep` per item. With an API key it also looks up existing objects by name so nothing is created twice.
- `fleet linear apply <manifest> [--yes]`: makes the writes in dependency order (team, labels, initiative, projects, issues, links, updates) and records each in the registry. Creates what is missing; updates title, description, state, status and labels of what the registry knows; never deletes. Asks before writing unless `--yes`.
- `fleet linear status [<workspace>]`: counts per kind from the registry.

The API key comes from `LINEAR_API_KEY`, else the macOS Keychain: `security find-generic-password -s fleet-linear -a <workspace> -w`. It is never printed, logged or written to a file. Store it once with `security add-generic-password -s fleet-linear -a <workspace> -w`.

## Setup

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

- `plan.md` names the Linear project; the wave table gains an `issue` column.
- At launch the orchestrator writes a manifest with one issue per lane (ref `<program>/<wave dir>/<lane>`) and applies it; each brief carries the issue key and its branch name.
- At wave end: one project update, then close the wave.
