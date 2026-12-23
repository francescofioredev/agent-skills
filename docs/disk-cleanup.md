# disk-cleanup

A disk check for a developer Mac. It reports where space went, proposes what can go, and deletes only what you pick. The scan is read-only.

It is for people who use Claude Code (or another coding agent) on macOS and keep running out of disk to package caches, Xcode data, Docker and old agent scratch folders.

## Why use it

`du` tells you sizes, not what is safe to delete. Cleaner apps don't know that a Claude Code scratchpad from a closed session is disposable and a running one is not. `docker system prune` on its own removes whatever Docker thinks is unused.

This skill keeps a list of known developer hotspots (`hotspots.tsv`) with a kind per line, skips running sessions and dirty worktrees, compares against the previous snapshot to show what grew, and deletes only what you pick. A plain prompt ("what is using my disk?") can find the same big folders, but it has to rediscover the hotspots and the safety rules every time.

## When not to use it

- **Linux or Windows.** macOS only. The scripts use macOS paths (`/System/Volumes/Data`, `~/Library`) and BSD `date` and `find`.
- **Docker is frozen.** The scan gives the Docker probe 10 seconds and then skips it. Before that cap existed, a frozen Docker hung one scan for 54 minutes.
- **The disk is nearly full.** A scan walks `$HOME` and needs working room. At 615 MB free, caches and old scratchpads came first and Docker had to wait.
- **You need data behind macOS privacy controls (TCC).** The scan cannot read those folders, so totals can fall short of `df`.
- **You want a cloud-scheduled run.** `/schedule` runs in the cloud and cannot see your disk. Use launchd (below).

## Requirements

- macOS and bash (the system bash is enough).
- `perl` (ships with macOS) for the Docker time cap.
- Optional: Docker, `brew`, `go`, `uv`, `pnpm`, `xcrun`. A hotspot whose tool is missing is skipped or prints one error line.
- To run it as a skill: Claude Code. The scripts also run on their own.

## Install

Project scope, for Claude Code:

```bash
npx skills add francescofioredev/agent-skills --skill disk-cleanup -a claude-code
```

This copies the skill to `.claude/skills/disk-cleanup/` in the current folder. Without `-a`, the CLI asks which agents to install for; add `-y` to skip its confirmation prompts. It also writes a `skills-lock.json` in the folder, which you can commit or ignore. Without `-g` the skill is only available in that project.

Global, so it works in every project:

```bash
npx skills add francescofioredev/agent-skills --skill disk-cleanup -g -a claude-code
```

## Use it

Ask Claude Code: `/disk-cleanup`, or "my disk is full, free up space".

1. The agent runs `scripts/scan.sh` (minutes, because it walks `$HOME`).
2. It shows one table: item, size, risk, grouped as scratchpads, caches, watch items and growth.
3. You pick what to clean.
4. It runs `scripts/clean.sh tmp caches "<label>"` for your picks (`tmp` = closed scratchpads; `caches` = every `cache` line in `hotspots.tsv`; any other argument names one hotspot, e.g. `"Homebrew cache"`) and reports free space before and after.

First scan: there is no snapshot yet, so the growth section lists the 15 biggest top-level folders and saves a baseline. From the second scan on it lists what grew by 1 GB or more.

### Run the scripts without an agent

```bash
bash .claude/skills/disk-cleanup/scripts/scan.sh
bash .claude/skills/disk-cleanup/scripts/clean.sh --dry-run tmp caches
bash .claude/skills/disk-cleanup/scripts/clean.sh tmp caches
```

`--dry-run` prints what would be removed and deletes nothing. It must be the first argument. Run it before the real thing.

What a real run cannot undo:

- `tmp` deletes each closed scratchpad folder whole. Clean git worktrees inside it go too: commits on a branch stay in their repo, but commits on a detached HEAD are lost.
- Naming a `watch` item deletes its folder with `rm -rf`. `"Docker VM disk"` removes Docker's VM image: every image, container and volume. `"Xcode archives"` removes every archived build, including the ones you need to symbolicate crash reports. Prefer `docker system prune` or Xcode's Organizer for these.

## What it scans

- **Free space** on the data volume.
- **Claude Code scratchpads** under `/private/tmp/claude-<uid>`. Those of open sessions, held open by a process, or changed in the last 3 hours are never touched. Dirty git worktrees inside them are skipped.
- **Hotspots** from `hotspots.tsv`: npm, pnpm, uv, pip, Go, Homebrew, Xcode (including its module cache), SwiftPM, puppeteer and Playwright as `cache` lines; Chrome caches, Xcode archives and Docker as `watch` lines. Each `cache` line is offered separately; the `caches` argument covers all of them, including ones the scan table lists only under their own name.
- **Docker** disk use, when the daemon answers within 10 seconds. It shows as one `Docker VM disk` line under watch items; if Docker is off or slow, the line is missing.
- **Growth** in top-level folders of `~`, `~/Library` and your project folder, compared with the snapshot from the previous scan.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `DISK_CLEANUP_HOTSPOTS` | `hotspots.tsv` in the skill | Your own hotspot list. Use it so a skill update does not overwrite your edits. |
| `DISK_CLEANUP_PROJECT_ROOT` | `~/Coding` | Folder with your code checkouts, scanned two levels deep for growth. |
| `DISK_CLEANUP_STATE` | `~/.local/state/disk-cleanup` | Where snapshots and `history.log` live. |
| `DISK_CLEANUP_TMPROOT` | `/private/tmp/claude-<uid>` | Scratchpad root; point it at a fake folder to test the scripts. |

Hotspot lines are `kind<TAB>label<TAB>path<TAB>command`:

| Kind | Behaviour |
|---|---|
| `cache` | Offered for cleanup; cleaned in unattended mode |
| `watch` | Size reported; cleaned only when you name its label |
| `keep` | Never touched; put the reason in the label |

An empty command means `rm -rf` of the path. Otherwise the command runs, for example `go clean -cache`. Use `-` as the path when the command needs none. Copy the shipped file, edit it, and point `DISK_CLEANUP_HOTSPOTS` at the copy:

```bash
cp .claude/skills/disk-cleanup/hotspots.tsv ~/my-hotspots.tsv
export DISK_CLEANUP_HOTSPOTS=~/my-hotspots.tsv
```

The skill also suggests new lines when a recurring folder over about 2 GB shows up in the growth report.

## Unattended run (weekly)

Unattended mode cleans closed scratchpads and `cache` hotspots only. It never touches `watch`, `keep` or Docker.

Scheduled agent runs in the cloud cannot reach your disk, so schedule the scripts with launchd. Save this as `~/Library/LaunchAgents/local.disk-cleanup.plist`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>local.disk-cleanup</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>-c</string>
    <string>S="$HOME/.claude/skills/disk-cleanup/scripts"; bash "$S/scan.sh" &amp;&amp; bash "$S/clean.sh" tmp caches</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
  <key>StartCalendarInterval</key>
  <dict><key>Weekday</key><integer>0</integer><key>Hour</key><integer>10</integer><key>Minute</key><integer>0</integer></dict>
  <key>StandardOutPath</key><string>/Users/YOU/Library/Logs/disk-cleanup.log</string>
  <key>StandardErrorPath</key><string>/Users/YOU/Library/Logs/disk-cleanup.log</string>
</dict>
</plist>
```

This runs on Sundays at 10:00 against a global install. Replace `YOU` with your username (`whoami`); launchd does not expand `~` or `$HOME` in log paths. For a project install, change `S=` to the absolute path of that project's `.claude/skills/disk-cleanup/scripts`. Then:

```bash
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/local.disk-cleanup.plist
launchctl kickstart gui/$(id -u)/local.disk-cleanup
tail ~/Library/Logs/disk-cleanup.log
```

The log holds the scan report and the free space before and after. Stop it with `launchctl bootout gui/$(id -u)/local.disk-cleanup`.

## Troubleshooting

- **The scan takes many minutes.** It walks `$HOME`. Give an agent a 600000 ms timeout for it, or run it yourself in a terminal.
- **`no cleanable hotspot named: ...`.** The label must match the second column of `hotspots.tsv` exactly, and only `cache` and `watch` lines are cleanable.
- **A hotspot prints an error line.** Its tool is not installed or not on `PATH` (common under launchd). Remove the line from your hotspot file or fix `PATH`.
- **Totals differ from `df`.** See the TCC note above.

## Results seen

- Weekly run, Oct 2026: free space 102.7 GB to 104.7 GB.
- Full disk on a developer laptop, Oct 2026: 615 MB free at the start. Caches, 50 old scratchpads and 28 clean worktrees freed 9.2 GB; a Docker prune later freed 16 GB inside Docker.
- Manual follow-up, Oct 2026: deleting 72 worktrees, Xcode DerivedData (34 GB), a VM image (11 GB) and a simulator runtime (29 GB) took free space from 33 GB to 93 GB.

## Update and uninstall

```bash
npx skills update disk-cleanup
npx skills remove disk-cleanup
```

Add `-g` to both for a global install. Snapshots stay in `~/.local/state/disk-cleanup`; delete that folder to forget them.
