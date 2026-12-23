# shellcheck shell=bash
# Sourced by scan.sh and clean.sh: tells which session dirs under $TMPROOT are in use.
TMPROOT="${DISK_CLEANUP_TMPROOT:-/private/tmp/claude-$(id -u)}"
UUID='[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}'

live_ids() {
  local f pid
  ps -axo command | grep -oE -- "--(resume|session-id)[= ]$UUID" | grep -oE "$UUID"
  for f in "$HOME"/.claude*/sessions/*.json "$HOME"/.claude*/*/sessions/*.json; do
    [ -f "$f" ] || continue
    pid=$(basename "$f" .json)
    kill -0 "$pid" 2>/dev/null && grep -oE "\"sessionId\": *\"$UUID\"" "$f" | grep -oE "$UUID"
  done
}

# Fills LIVE with session dirs; LIVE_UNKNOWN=1 when an open session's scratchpad can't be found.
load_live() {
  local id t files pads root
  LIVE=$'\n'; LIVE_UNKNOWN=0
  root=$(cd "$TMPROOT" 2>/dev/null && pwd -P) || return 0
  while read -r id; do
    [ -n "$id" ] || continue
    pads=""; files=0
    for t in "$HOME"/.claude*/projects/*/"$id".jsonl "$HOME"/.claude*/*/projects/*/"$id".jsonl; do
      [ -f "$t" ] || continue
      files=1
      pads="$pads$(LC_ALL=C grep -ohE '"scratchpadDirectory": *"[^"]*"' "$t" | cut -d'"' -f4 | sort -u)"$'\n'
    done
    for t in "$TMPROOT"/*/"$id"/; do [ -d "$t" ] && pads="$pads$t"$'\n'; done
    pads=$(printf "%s" "$pads" | sed -nE "s#^$TMPROOT/([^/]+/[^/]+).*#\1#p")
    LIVE="$LIVE$pads"$'\n'
    # No transcript means the session has not had a turn yet, so it has no scratchpad.
    if [ "$files" = 1 ] && [ -z "$pads" ]; then
      LIVE_UNKNOWN=1; echo "open session with no known scratchpad: $id — keeping every s/* dir" >&2
    fi
  done < <(live_ids | sort -u)
  LIVE="$LIVE$(lsof -n -P -u "$(id -u)" -Fn 2>/dev/null | sed -nE "s#^n$root/([^/]+/[^/]+).*#\1#p" | sort -u)"$'\n'
}

is_live() {
  local rel="${1#"$TMPROOT"/}"; rel="${rel%/}"
  case "$LIVE" in *$'\n'"$rel"$'\n'*) return 0 ;; esac
  case "$rel" in s/*) [ "$LIVE_UNKNOWN" = 1 ] && return 0 ;; esac
  [ -n "$(find "$1" -maxdepth 3 -newermt '-3 hours' -print -quit 2>/dev/null)" ]
}
