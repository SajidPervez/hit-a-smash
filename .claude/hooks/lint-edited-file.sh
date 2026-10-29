#!/bin/sh
# PostToolUse hook: lint the file Claude just edited. Exit 2 feeds ESLint's output back to
# Claude so it fixes the problem in the same turn. Same rules CI runs, scoped to one file.
file=$(jq -r '.tool_input.file_path // empty')

case "$file" in
  *.ts|*.tsx|*.js|*.jsx|*.mjs) ;;
  *) exit 0 ;;
esac
[ -f "$file" ] || exit 0

cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
out=$(npx --no-install eslint --no-warn-ignored "$file" 2>&1) || {
  printf '%s\n' "$out" >&2
  exit 2
}
