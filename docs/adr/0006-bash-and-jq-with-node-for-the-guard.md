# 0006: Scripts are Bash with jq, and only the guard uses Node

- Date: 2026-12-31
- Status: accepted

## Context

The scripts mostly run git, and they must work in every agent without an install step. macOS still ships Bash 3.2. Reading
a shell command the way a shell does, which the guard must, isn't practical in Bash. Claude Code itself doesn't need Node.

## Decision

`worktree.sh`, `stack.sh` and `check.sh` are Bash 3.2 with `git` and `jq`. The guard is a small `sh` script that looks for
the feature folder's marker, and starts a Node script only when it finds one.

## Alternatives

- **Everything in Node.** One language and easier tests, but a second runtime for people who only want the skills.
- **The guard in Bash.** No Node at all, but quoting and nesting would be read wrongly, which either blocks harmless
  commands or lets others through.
- **The guard as a Node hook directly.** It would start Node before every tool call of every session. Because the hook
  blocks when it fails, it would also stop all work on a machine without Node.

## Consequences

Ordinary sessions pay a few milliseconds per call and need no Node. In a feature folder without Node the guard blocks every
call and says why. The scripts have to avoid newer Bash features; the tests run them with the system's Bash.
