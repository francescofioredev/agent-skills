#!/bin/bash
# Read-only disk report. Writes a size snapshot to compare against next week.
set -u
SKILL="$(cd "$(dirname "$0")/.." && pwd)"
STATE="$HOME/.local/state/disk-cleanup"
TMPROOT="/private/tmp/claude-$(id -u)"
QUAR="$HOME/.local/state/disk-reclaim/quarantine"
mkdir -p "$STATE"

kb() { du -sk "$1" 2>/dev/null | cut -f1; }
h() { awk -v k="${1:-0}" 'BEGIN{ if (k>=1048576) printf "%.1fG", k/1048576; else printf "%dM", k/1024 }'; }
running_ids() { ps -axo command | grep -o -- '--resume=[0-9a-f-]*' | cut -d= -f2 | grep . | sort -u; }

echo "## Free space"
df -k /System/Volumes/Data | tail -1 | awk '{printf "%.1fG free of %.0fG (%s used)\n", $4/1048576, $2/1048576, $5}'

if [ -d "$QUAR" ]; then
  echo
  echo "## disk-reclaim quarantine (expired runs are freed by: reclaimctl expire --confirm)"
  cutoff=$(date -v-7d +%Y%m%d)
  for r in "$QUAR"/*/; do
    [ -d "$r" ] || continue
    name=$(basename "$r"); day=${name%%-*}
    [ "$day" -lt "$cutoff" ] && st=EXPIRED || st=restorable
    echo "$(h "$(kb "$r")")	$name	$st"
  done
fi

echo
echo "## Claude scratchpads in $TMPROOT"
RUN=$(running_ids | tr '\n' '|'); RUN=${RUN%|}
closed=0; nclosed=0; live=0
for s in "$TMPROOT"/*/*/; do
  [ -d "$s" ] || continue
  id=$(basename "$s"); k=$(kb "$s")
  if { [ -n "$RUN" ] && echo "$id" | grep -qE "$RUN"; } || [ -n "$(find "$s" -maxdepth 3 -newermt '-3 hours' -print -quit 2>/dev/null)" ]; then
    live=$((live + k)); continue
  fi
  closed=$((closed + k)); nclosed=$((nclosed + 1))
  find "$s" -maxdepth 3 -name .git 2>/dev/null | while read -r g; do
    w=$(dirname "$g"); n=$(git -C "$w" status --porcelain 2>/dev/null | wc -l | tr -d ' ')
    [ "$n" != "0" ] && echo "  dirty, will be skipped: $w ($n changes)"
  done
done
echo "closed sessions: $nclosed, $(h $closed) reclaimable · live sessions: $(h $live), untouched"

echo
echo "## Hotspots"
grep -v '^#' "$SKILL/hotspots.tsv" | while IFS=$'\t' read -r kind label path cmd; do
  [ -n "$kind" ] || continue
  if [ "$path" = - ]; then echo "$kind	n/a	$label	$cmd"; continue; fi
  p="${path/#\~/$HOME}"; [ -e "$p" ] || continue
  echo "$kind	$(h "$(kb "$p")")	$label	$path"
done

if docker info >/dev/null 2>&1; then
  echo; echo "## Docker"; docker system df
fi

echo
echo "## Growth since last scan (top-level dirs ≥1G that grew ≥1G, or are new; node_modules excluded)"
snap="$STATE/snapshot-$(date +%Y%m%d).tsv"
prev=$(ls "$STATE"/snapshot-*.tsv 2>/dev/null | grep -v "$snap" | tail -1)
for d in "$HOME"/* "$HOME"/.[!.]* "$HOME"/Library/* "$HOME"/Library/Caches/* "$HOME"/Library/Developer/* "$HOME"/Coding/* "$HOME"/Coding/*/*; do
  # pnpm node_modules are APFS clones of the store; du counts each copy in full.
  [ -d "$d" ] && [ ! -L "$d" ] && printf "%s\t%s\n" "$(du -sk -I node_modules "$d" 2>/dev/null | cut -f1)" "$d"
done > "$snap"
if [ -n "$prev" ]; then
  echo "(vs $(basename "$prev"))"
  awk -F'\t' 'NR==FNR{old[$2]=$1; next} $1>=1048576 && (!($2 in old) || $1-old[$2]>=1048576){printf "+%.1fG\t%.1fG\t%s\n", ($1-old[$2])/1048576, $1/1048576, $2}' "$prev" "$snap" | sort -rn | head -20
else
  echo "(first scan — baseline saved; biggest top-level dirs:)"
  sort -rn "$snap" | head -15 | awk -F'\t' '{printf "%.1fG\t%s\n", $1/1048576, $2}'
fi
