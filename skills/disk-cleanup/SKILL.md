---
name: disk-cleanup
description: Weekly disk-space analysis and cleanup for a developer Mac. Use when the disk is full or low, or when asked to "clean the disk", "free up space", "disk full", "pulisci il disco", "libera spazio", "disco pieno", or /disk-cleanup. Scans known cache hotspots, Claude Code scratchpads and growth since last week, proposes what to remove, and deletes only what the user picks.
---

# disk-cleanup

Weekly routine for macOS only. `DISK_CLEANUP_PROJECT_ROOT` (default `~/Coding`) sets the code folder scanned for growth. Analysis is read-only. Nothing is deleted without the user's pick.

## Files

Paths below are relative to this skill's directory.

| File | Role |
|---|---|
| `scripts/scan.sh` | read-only report: free space, Claude scratchpads, hotspots, Docker, growth vs last scan |
| `scripts/clean.sh` | deletes what is named: `tmp`, `caches`, or a hotspot label |
| `scripts/live.sh` | sourced by both: tells which scratchpads are in use |
| `hotspots.tsv` | the points of interest — `cache` (offered), `watch` (reported), `keep` (never touched). `DISK_CLEANUP_HOTSPOTS` points at a personal copy |
| `~/.local/state/disk-cleanup/` (`DISK_CLEANUP_STATE`) | weekly size snapshots + `history.log` (free space before/after each run) |

## Procedure

1. **Scan.** `bash <skill-dir>/scripts/scan.sh` with a 600000 ms timeout; it walks `$HOME` and takes minutes.
2. **Present** one table: item · size · risk. Group as scratchpads / caches / watch / growth. Name every `keep` item and every dirty worktree you are leaving alone.
3. **Ask** with `AskUserQuestion`, multiSelect, one option per group.
4. **Clean** with `bash <skill-dir>/scripts/clean.sh tmp caches "<label>"…`. Add `--dry-run` first to list what would go.
5. **Learn.** If the growth section shows a new directory over ~2G that will come back (a cache, a build output), add it to `hotspots.tsv` and tell the user. A thing the user wants kept goes in as `keep` with the reason in the label.
6. **Report** free space before → after.

## Unattended mode

When a scheduled task runs this skill, nobody is there to pick:

1. Run `scan.sh`.
2. Run `clean.sh tmp caches` — closed scratchpads and `cache` hotspots only.
3. Never clean `watch` or `keep` items or Docker.
4. End with a short report: free space before → after, what was cleaned, and what is left for the user — `watch` items over 5G, dirty worktrees, growth ≥1G since last scan.

## Rules

- **Absolute paths only.** Scratchpad dirs start with `-` (`-Users-…`); a relative path reads as a flag to `rm`, `stat` and `du`.
- **Never touch a live session.** A scratchpad is live if an open session owns it (`~/.claude/sessions` or `--resume` gives the session, its transcript names the scratchpad), a process holds a file in it, or anything in it changed in the last 3 hours. If an open session's scratchpad can't be found, every `s/*` dir is kept. `scripts/live.sh` holds the rule for both scripts.
- **Never delete a dirty worktree.** Removing a clean one keeps its branch; `git worktree prune` cleans the metadata afterwards.
- **`watch` items are cleaned only when the user names them.** `keep` items never.
- **Docker** is pruned only when its daemon is running and the user picks it: `docker system prune`.
