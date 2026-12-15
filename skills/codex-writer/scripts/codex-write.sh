#!/usr/bin/env bash
# Usage: codex-write.sh <brief.md> <out.md> [--resume <session-id>]  (brief/out: absolute paths)
# Env: CODEX_WRITER_MODEL, CODEX_WRITER_EFFORT. Prints "session: <id>" on stdout.
set -euo pipefail
brief=$1; out=$2; resume=${4:-}
model=${CODEX_WRITER_MODEL:-gpt-6.1-sol}
effort=${CODEX_WRITER_EFFORT:-medium}
# An empty cwd keeps repo AGENTS.md files out of the writer's context.
work=$(mktemp -d "${TMPDIR:-/tmp}/codex-writer.XXXXXX")
log=$work/run.log
cd "$work"
common=(--skip-git-repo-check -m "$model" -c model_reasoning_effort="\"$effort\"" -o "$out")
if [[ -n $resume ]]; then
  codex exec resume "${common[@]}" "$resume" - < "$brief" >"$log" 2>&1
else
  codex exec -s read-only "${common[@]}" - < "$brief" >"$log" 2>&1
fi || { tail -20 "$log" >&2; exit 1; }
sid=$(grep -m1 -oE 'session id: [0-9a-f-]+' "$log" | awk '{print $3}')
echo "session: ${sid:-${resume:-unknown}}"
