# disk-cleanup

A weekly disk check for a developer Mac. It reports where space went, proposes what can go, and deletes only what you pick. Analysis is read-only.

```bash
npx skills add francescofioredev/agent-skills --skill disk-cleanup -g
```

## When it triggers

"Disk full", "free up space", "clean the disk", `/disk-cleanup`, and the Italian "pulisci il disco", "libera spazio", "disco pieno". It is also meant for a scheduled weekly run.

## What it scans

- **Free space** on the data volume.
- **Claude Code scratchpads** under `/private/tmp/claude-<uid>`. Sessions that are still running (`--resume=<id>` in `ps`) or changed in the last 3 hours are never touched. Dirty git worktrees inside them are skipped.
- **Hotspots** from `hotspots.tsv`: npm, pnpm, uv, pip, Go, Homebrew, Xcode, SwiftPM, Playwright, Docker and others.
- **Docker** disk use, when the daemon is running.
- **Growth since last week**: top-level folders of `~`, `~/Library` and `~/Coding` that grew by 1G or more, compared with the snapshot saved by the previous scan.

## Hotspot kinds

| Kind | Behaviour |
|---|---|
| `cache` | Offered for cleanup; cleaned in unattended mode |
| `watch` | Size reported; cleaned only when you name it |
| `keep` | Never touched; put the reason in the label |

Each line is `kind	label	path	command`. An empty command means `rm -rf` of the path; otherwise the command runs (for example `brew cleanup -s`, `go clean -cache`). Add your own lines: the skill also suggests new ones when a recurring folder over ~2G shows up in the growth report.

## Interactive run

1. `scan.sh` builds the report (it walks `$HOME`, so it takes minutes).
2. The agent shows one table (item, size, risk) and asks what to clean.
3. `clean.sh tmp caches "<label>"` deletes the chosen items.
4. Free space before → after is reported and appended to `~/.local/state/disk-cleanup/history.log`.

## Unattended run

For a scheduled task: scan, clean closed scratchpads and `cache` hotspots only, never `watch`, `keep` or Docker, and end with a short report of what is left for you.

## Requirements

macOS and bash. Docker is optional.
