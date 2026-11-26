#!/usr/bin/env bash
# Photoreal scene via ChatGPT image generation through the Codex CLI (ChatGPT login, no API key). Ask the user first: it spends their quota.
# Usage: scene.sh <out.png> "<scene>" [--photo place.jpg]... [--look "<style>" | --look-file f] [--ratio 3:2] [reference.png ...]
# --photo: real photos of the place, kept as they are. References: flat mockups with the real artwork, reproduced, never redrawn.
set -euo pipefail

usage="Usage: $0 <out.png> \"<scene>\" [--photo place.jpg]... [--look \"<style>\" | --look-file f] [--ratio 3:2] [reference.png ...]"
if [ $# -lt 2 ]; then echo "$usage" >&2; exit 2; fi
abs() { echo "$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"; }

mkdir -p "$(dirname "$1")"; out="$(abs "$1")"; scene="$2"; shift 2
photos=(); refs=(); look=""; ratio=""
while [ $# -gt 0 ]; do
  case "$1" in --photo|--look|--look-file|--ratio) [ $# -ge 2 ] || { echo "$1 needs a value" >&2; echo "$usage" >&2; exit 2; } ;; esac
  case "$1" in
    --photo) [ -f "${2:-}" ] || { echo "--photo: file not found: ${2:-}" >&2; exit 2; }; photos+=("$(abs "$2")"); shift 2 ;;
    --look) look="${2:-}"; shift 2 ;;
    --look-file) [ -f "${2:-}" ] || { echo "--look-file: file not found: ${2:-}" >&2; exit 2; }; look="$(cat "$2")"; shift 2 ;;
    --ratio) ratio="${2:-}"; [[ "$ratio" =~ ^[0-9]+:[0-9]+$ ]] || { echo "--ratio must look like 3:2" >&2; exit 2; }; shift 2 ;;
    --*) echo "Unknown option: $1" >&2; echo "$usage" >&2; exit 2 ;;
    *) [ -f "$1" ] || { echo "Reference not found: $1" >&2; exit 2; }; refs+=("$(abs "$1")"); shift ;;
  esac
done
np=${#photos[@]}; nr=${#refs[@]}

rules=""
if [ "$np" -gt 0 ]; then
  rules+="The first ${np} attached image(s) are real photos of the place. Keep the place exactly as photographed: architecture, materials, colours, layout, furniture and light direction. Change only what the scene asks for; do not tidy, restyle or add rooms. "
fi
if [ "$nr" -gt 0 ]; then
  rules+="The last ${nr} attached image(s) show the brand's real artwork. Reproduce that artwork faithfully on the surface the scene describes: same shapes, colours, proportions and text. Do not redraw, restyle, translate or add any text or logo. If you cannot keep it exact, keep it simpler rather than different. "
else
  rules+="No brand artwork is attached. Leave every printable surface (labels, signs, screens) blank or plain unless the scene says otherwise; never invent logos or readable brand text. "
fi
rules+="Photographic realism, natural light, true-to-life materials, no watermark, no extra brands."
[ -n "$look" ] && rules+=" Shared look for the whole set, follow it exactly: ${look%.}."
[ -n "$ratio" ] && rules+=" Aspect ratio ${ratio}."

prompt="Use your built-in image_gen tool (not the CLI, no API key) to generate exactly ONE image.
Scene: ${scene}
Rules: ${rules}
When done, copy the generated file from \$CODEX_HOME/generated_images to ${out} and reply with only that absolute path."

if ! command -v codex >/dev/null; then
  echo "Codex CLI not found. Install it and run 'codex login' with a ChatGPT account, or paste the prompt below into ChatGPT with the images attached in this order." >&2
  echo "--- prompt ---"; echo "$prompt"
  echo "--- images ---"
  for p in ${photos[@]+"${photos[@]}"}; do echo "photo: $p"; done
  for r in ${refs[@]+"${refs[@]}"}; do echo "reference: $r"; done
  exit 2
fi

workdir="$(dirname "$out")"
log="$(mktemp)"; trap 'rm -f "$log"' EXIT
imgs=()
for f in ${photos[@]+"${photos[@]}"} ${refs[@]+"${refs[@]}"}; do imgs+=(-i "$f"); done

rm -f "$out"
# Prompt goes via stdin because -i is variadic and would swallow a positional prompt.
printf '%s' "$prompt" | codex exec --skip-git-repo-check --ephemeral -s workspace-write -C "$workdir" ${imgs[@]+"${imgs[@]}"} >"$log" 2>&1 || true

if [ -s "$out" ]; then echo "$out"; exit 0; fi
if grep -qiE "refresh token|sign in again|unauthorized" "$log"; then
  echo "Codex session expired: run 'codex login' (interactive), then retry." >&2
else
  echo "No image produced. Last Codex output:" >&2; tail -20 "$log" >&2
fi
exit 1
