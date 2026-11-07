#!/usr/bin/env bash
# Photoreal mood scene via ChatGPT image generation through the Codex CLI (ChatGPT login, no API key).
# Usage: scene.sh <out.png> "<scene description>" [reference.png ...]
# References are flat mockups carrying the real artwork; the scene must reproduce them, not reinvent them.
set -euo pipefail

if [ $# -lt 2 ]; then echo "Usage: $0 <out.png> \"<scene description>\" [reference.png ...]" >&2; exit 2; fi
command -v codex >/dev/null || { echo "Codex CLI not found. Install it and run 'codex login' with a ChatGPT account." >&2; exit 2; }

out="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"; shift
scene="$1"; shift
workdir="$(dirname "$out")"
log="$(mktemp)"; trap 'rm -f "$log"' EXIT

imgs=()
for ref in "$@"; do imgs+=(-i "$(cd "$(dirname "$ref")" && pwd)/$(basename "$ref")"); done

ref_rule="No reference images are attached. Leave every printable surface (labels, signs, screens) blank or plain unless the scene says otherwise; never invent logos or readable brand text."
if [ ${#imgs[@]} -gt 0 ]; then
  ref_rule="Attached reference image(s) show the brand's real artwork. Reproduce that artwork faithfully on the surface the scene describes: same shapes, colours, proportions and text. Do not redraw, restyle, translate or add any text or logo. If you cannot keep it exact, keep it simpler rather than different."
fi

prompt="Use your built-in image_gen tool (not the CLI, no API key) to generate exactly ONE image.
Scene: ${scene}
Rules: ${ref_rule} Photographic realism, natural light, true-to-life materials, no watermark, no extra brands.
When done, copy the generated file from \$CODEX_HOME/generated_images to ${out} and reply with only that absolute path."

# Prompt goes via stdin because -i is variadic and would swallow a positional prompt.
if ! printf '%s' "$prompt" | codex exec --skip-git-repo-check --ephemeral -s workspace-write -C "$workdir" ${imgs[@]+"${imgs[@]}"} >"$log" 2>&1; then
  :
fi

if [ -s "$out" ]; then echo "$out"; exit 0; fi
if grep -qiE "refresh token|sign in again|unauthorized" "$log"; then
  echo "Codex session expired: run 'codex login' (interactive), then retry." >&2
else
  echo "No image produced. Last Codex output:" >&2; tail -20 "$log" >&2
fi
exit 1
