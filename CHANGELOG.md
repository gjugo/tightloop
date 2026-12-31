# Changelog

One dated entry of 2–3 lines per pull request, newest first.

## 2026-12-31: Every feature gets its own folder

`/tightloop:worktree` makes a folder with a worktree of every repo a plan touches, its own ports and its own databases,
and removes all of it again. It needs `git` and `jq`. Each repo gets a `scripts/worktree-env.sh` on first use.

## 2026-12-31: Features can be planned

`/tightloop:spec` researches a request, asks what matters, and writes a plan with acceptance criteria, phases, mockups
and ADR drafts for approval. For Claude Code; `worktree`, `build` and `qa` follow (ADR 0001–0005).
