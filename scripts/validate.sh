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
  desc=$(printf '%s\n' "$fm" | sed -n 's/^description: *//p' | head -1)
  case "$desc" in [\"\'\|\>]*) ;; *": "*) err "$name" "description has an unquoted ': ' (breaks YAML); quote it or use >-" ;; esac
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

for dir in plugins/*/; do
  [ -d "$dir" ] || continue
  name=$(basename "$dir"); pj="$dir.claude-plugin/plugin.json"
  [ -f "$pj" ] || { err "$name" "missing .claude-plugin/plugin.json"; continue; }
  pname=$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).name)' "$pj") || err "$name" "invalid plugin.json"
  [ "$pname" = "$name" ] || err "$name" "plugin.json name '$pname' differs from folder"
  while IFS= read -r s; do
    node --check "$s" || err "$name" "syntax error in $s"
  done < <(find "$dir" -type f \( -name '*.mjs' -o -name '*.js' \))
  for sk in "$dir"skills/*/; do
    [ -f "${sk}SKILL.md" ] || continue
    sname=$(basename "$sk")
    fname=$(awk 'NR==1{next} /^---$/{exit} {print}' "${sk}SKILL.md" | sed -n 's/^name: *//p' | head -1)
    [ "$fname" = "$sname" ] || err "$name/$sname" "frontmatter name '$fname' differs from folder"
  done
done

if grep -rnIE '/Users/[a-z]|/home/[a-z]' skills plugins; then err "skills" "absolute home paths found"; fi

[ "$fail" = 0 ] && echo "All skills valid."
exit "$fail"
