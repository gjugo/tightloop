# 0004: One guard hook, and no others

- Date: 2026-12-31
- Status: accepted

## Context

After approval, the build runs without anyone watching. It must not push to other branches, merge, edit outside its
feature folder, or open a pull request that hasn't passed QA. Instructions alone don't guarantee that. Hooks do more,
but they run in every session and are hard to debug.

## Decision

The plugin has one `PreToolUse` hook that blocks those four cases. It acts only in a feature folder with the marker file
that `worktree` writes, and blocks when it fails itself. A plain script, `check.sh`, verifies the result before each pull
request, in every agent.

## Alternatives

- **No hook.** One wrong push by an unwatched agent costs more than a small script.
- **More hooks**: formatting after edits, `Stop` hooks, reminders. The gates and `check.sh` find the same problems, and
  `Stop` hooks can loop forever.
- **Hooks in the skills.** Only plugin hooks also cover what subagents do.

## Consequences

Ordinary sessions are not affected. The hook matches text, so a script can get around it: it is a safety net, and branch
protection and missing production credentials are the real limits. Codex and OpenCode have only `check.sh` and those.
