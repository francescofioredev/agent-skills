#!/bin/bash
# Usage: clean.sh tmp | caches | "<hotspot label>" ...  — deletes only what is named.
set -u
SKILL="$(cd "$(dirname "$0")/.." && pwd)"
STATE="$HOME/.local/state/disk-cleanup"
TMPROOT="/private/tmp/claude-$(id -u)"
mkdir -p "$STATE"

free_g() { df -k /System/Volumes/Data | tail -1 | awk '{printf "%.1f", $4/1048576}'; }
before=$(free_g)

clean_tmp() {
  local RUN s id repos=""
  RUN=$(ps -axo command | grep -o -- '--resume=[0-9a-f-]*' | cut -d= -f2 | grep . | sort -u | tr '\n' '|'); RUN=${RUN%|}
  for s in "$TMPROOT"/*/*/; do
    [ -d "$s" ] || continue
    id=$(basename "$s")
    { [ -n "$RUN" ] && echo "$id" | grep -qE "$RUN"; } && continue
    [ -n "$(find "$s" -maxdepth 3 -newermt '-3 hours' -print -quit 2>/dev/null)" ] && continue
    dirty=0
    while read -r g; do
      w=$(dirname "$g")
      if [ -n "$(git -C "$w" status --porcelain 2>/dev/null)" ]; then dirty=1; echo "skip (dirty worktree): $w"; fi
      repos="$repos$(git -C "$w" rev-parse --git-common-dir 2>/dev/null)
"
    done < <(find "$s" -maxdepth 3 -name .git 2>/dev/null)
    [ "$dirty" = 1 ] && continue
    rm -rf "$s"
  done
  find "$TMPROOT" -mindepth 1 -maxdepth 1 -type d -empty -delete
  # Removed worktrees leave metadata in their parent repo; branches are kept.
  printf "%s" "$repos" | sort -u | while read -r gd; do
    [ -d "$gd" ] && git --git-dir="$gd" worktree prune
  done
}

clean_hotspot() {
  local want="$1" found=0
  while IFS=$'\t' read -r kind label path cmd; do
    [ "$kind" = cache ] || [ "$kind" = watch ] || continue
    [ "$want" = caches ] && [ "$kind" != cache ] && continue
    [ "$want" != caches ] && [ "$want" != "$label" ] && continue
    found=1
    p="${path/#\~/$HOME}"
    echo "cleaning: $label"
    if [ -n "$cmd" ]; then (eval "$cmd") 2>&1 | tail -1; else rm -rf "$p"; fi
  done < <(grep -v '^#' "$SKILL/hotspots.tsv")
  [ "$found" = 1 ] || echo "no cleanable hotspot named: $want"
}

for arg in "$@"; do
  case "$arg" in
    tmp) clean_tmp ;;
    *) clean_hotspot "$arg" ;;
  esac
done

after=$(free_g)
printf "%s\tbefore=%sG\tafter=%sG\t%s\n" "$(date +%F)" "$before" "$after" "$*" >> "$STATE/history.log"
echo "free: ${before}G → ${after}G"
