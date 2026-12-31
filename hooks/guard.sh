#!/bin/sh
# Runs before every tool call of every session, so it only looks for the marker that worktree.sh writes. Without one it
# is done, and needs neither node nor jq. With one, guard.mjs decides.
# Codex loads hooks.json too, and ignores "args" there, so the command has to be one string. The guard is for Claude Code,
# which always sets CLAUDE_PROJECT_DIR.
[ -n "${CLAUDE_PROJECT_DIR:-}" ] || exit 0
for start in "$CLAUDE_PROJECT_DIR" "$PWD"; do
  dir="$start"
  while [ -n "$dir" ]; do
    if [ -f "$dir/.tightloop.json" ]; then
      command -v node >/dev/null || { echo "tightloop's guard needs node, which is not installed" >&2; exit 2; }
      exec node "$(dirname "$0")/guard.mjs" "$dir"
    fi
    dir="${dir%/*}"
  done
done
exit 0
