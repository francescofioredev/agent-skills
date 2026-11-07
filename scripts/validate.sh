#!/usr/bin/env bash
# Checks each skill's frontmatter, doc page and script syntax.
set -u
cd "$(dirname "$0")/.."
fail=0
err() { echo "FAIL $1: $2"; fail=1; }

for dir in skills/*/; do
  name=$(basename "$dir"); md="$dir/SKILL.md"
  [ -f "$md" ] || { err "$name" "missing SKILL.md"; continue; }
  [ "$(head -1 "$md")" = "---" ] || err "$name" "SKILL.md must start with frontmatter"
  fm=$(awk 'NR==1{next} /^---$/{exit} {print}' "$md")
  fname=$(printf '%s\n' "$fm" | sed -n 's/^name: *//p' | head -1)
  [ "$fname" = "$name" ] || err "$name" "frontmatter name '$fname' differs from folder"
  [[ "$name" =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]] || err "$name" "name must be kebab-case"
  printf '%s\n' "$fm" | grep -q '^description:' || err "$name" "missing description"
  printf '%s\n' "$fm" | grep -q 'TODO' && err "$name" "description still has a TODO"
  [ -f "docs/$name.md" ] || err "$name" "missing docs/$name.md"
  grep -q "(docs/$name.md)" README.md || err "$name" "not listed in README.md"
  for s in "$dir"scripts/*; do
    [ -f "$s" ] || continue
    case "$s" in
      *.sh) bash -n "$s" || err "$name" "syntax error in $s" ;;
      *.mjs|*.js) node --check "$s" || err "$name" "syntax error in $s" ;;
      *.py) python3 -m py_compile "$s" || err "$name" "syntax error in $s" ;;
    esac
  done
done

if grep -rnIE '/Users/[a-z]|/home/[a-z]' skills; then err "skills" "absolute home paths found"; fi

[ "$fail" = 0 ] && echo "All skills valid."
exit "$fail"
