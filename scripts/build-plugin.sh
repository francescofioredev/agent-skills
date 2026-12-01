#!/usr/bin/env bash
# Builds brand-studio.plugin (and brand-identity.zip) for upload in Claude desktop / Cowork.
# Usage: build-plugin.sh <out-dir> [--short-description]
set -eu
out=""; short=0
for a in "$@"; do
  case "$a" in
    --short-description) short=1 ;;
    -*) echo "unknown option: $a" >&2; exit 2 ;;
    *) out=$a ;;
  esac
done
[ -n "$out" ] || { echo "usage: build-plugin.sh <out-dir> [--short-description]" >&2; exit 2; }
mkdir -p "$out"; out=$(cd "$out" && pwd)
cd "$(dirname "$0")/.."
command -v zip >/dev/null || { echo "zip is missing: install it (brew install zip / apt install zip)" >&2; exit 2; }
command -v node >/dev/null || { echo "node 18+ is missing: install it from nodejs.org" >&2; exit 2; }

stage=$(mktemp -d); trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/plugin/.claude-plugin" "$stage/plugin/skills"
cp -R skills/brand-identity "$stage/plugin/skills/brand-identity"
find "$stage" \( -name .DS_Store -o -name '*.pyc' \) -delete
find "$stage" -name __pycache__ -type d -prune -exec rm -rf {} +

if [ "$short" = 1 ]; then
  node -e '
    const fs=require("fs"),f=process.argv[1];
    let t=fs.readFileSync(f,"utf8");
    const d="Create, refresh or extend a brand identity: strategy, logo, colour, type, mockups, tokens, asset kit. Use for brand, logo, palette, brand typography or guidelines requests.";
    t=t.replace(/^description:[\s\S]*?(?=^[a-z-]+:|^---$)/m,"description: "+d+"\n");
    fs.writeFileSync(f,t);
  ' "$stage/plugin/skills/brand-identity/SKILL.md"
  len=$(awk 'NR==1{next} /^---$/{exit} /^description:/{sub(/^description: */,""); print length($0)}' "$stage/plugin/skills/brand-identity/SKILL.md")
  echo "short description: $len chars"
fi

ver=$(node -e 'console.log(JSON.parse(require("fs").readFileSync(".claude-plugin/marketplace.json","utf8")).plugins.find((p)=>p.name==="brand-studio").version)')
cat > "$stage/plugin/.claude-plugin/plugin.json" <<JSON
{
  "name": "brand-studio",
  "version": "$ver",
  "description": "Brand identity toolkit: strategy, logo, colour, type, mockups, tokens and asset kit.",
  "author": { "name": "Francesco Fiore" }
}
JSON

rm -f "$out/brand-studio.plugin" "$out/brand-identity.zip"
(cd "$stage/plugin" && zip -qr "$out/brand-studio.plugin" .claude-plugin skills)
(cd "$stage/plugin/skills" && zip -qr "$out/brand-identity.zip" brand-identity)
unzip -l "$out/brand-studio.plugin" | sed -n '1,8p;$p'
echo "wrote $out/brand-studio.plugin and $out/brand-identity.zip"
