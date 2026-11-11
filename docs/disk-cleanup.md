# disk-cleanup

A weekly disk check for a developer Mac. It reports where space went, proposes what can go, and deletes only what you pick. Analysis is read-only.

```bash
npx skills add francescofioredev/agent-skills --skill disk-cleanup -g
```

## Why use it

`du` tells you sizes, not what is safe to delete. CleanMyMac-style apps don't know that a Claude Code scratchpad from a closed session is disposable and a running one is not. `docker system prune` on its own removes whatever Docker thinks is unused.

This skill keeps a list of known developer hotspots (`hotspots.tsv`) with a kind per line, skips running sessions and dirty worktrees, compares against last week's snapshot to show what grew, and deletes only what you pick. A plain prompt ("what is using my disk?") can find the same big folders, but it has to rediscover the hotspots and the safety rules every time.

## When not to use it

- **Docker is frozen.** The scan runs `docker info` with no timeout. In one session a frozen Docker hung the scan for 54 minutes. Quit Docker Desktop first, or skip the scan and clean by hand.
- **Unattended mode cannot empty the quarantine.** Auto mode blocks the expire command, so the space stays used until you run it.
- **The disk is nearly full.** A scan walks `$HOME` and needs working room. At 615 MB free, caches and old scratchpads came first and Docker had to wait.
- **You need macOS-protected data.** The scan cannot read folders behind privacy controls (TCC), so totals can fall short of `df`.
- The free-space figure reads the data volume (`/System/Volumes/Data`). An earlier ad hoc answer read the system volume and undercounted by a wide margin.

## In practice

- **Weekly scheduled run, Oct 2026.** Free space 102.7 GB to 104.7 GB. 2.9 GB stayed in quarantine because unattended mode may not delete.
- **Full disk on a developer laptop, Oct 2026.** 615 MB free at the start. Caches, 50 old scratchpads and 28 clean worktrees freed 9.2 GB; a Docker prune later freed 16 GB inside Docker.
- **Manual follow-up, Oct 2026.** A first estimate of about 24 GB was wrong; the redo found about 70 GB. Deleting 72 worktrees, Xcode DerivedData (34 GB), a VM image (11 GB) and a simulator runtime (29 GB) took free space from 33 GB to 93 GB.
- **On demand, Nov 2026.** Free 20.6 GB to 41 GB (+20.4 GB), plus 4.1 GB from Docker. The quarantine and a 9.5 GB browser cache were left for the user.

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
