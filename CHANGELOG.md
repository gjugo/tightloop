# Changelog

One dated entry of 2–3 lines per pull request, newest first.

## 2027-01-01: Removing a feature leaves you on the current main

`worktree remove` now also prunes references to deleted remote branches, and brings each checkout to its updated base branch.
A checkout with uncommitted changes, or on a branch that isn't merged, stays as it is, and the script says why.

## 2027-01-01: Long builds survive a compacted conversation

After a compaction, `build` reads the skill, the plan and the git state again, and it writes small decisions into the plan
with each task. It checks types, lint and the changed tests before each task's commit, and ends with how to start the app.

## 2027-01-01: Worktree setup works next to a secret guard

`worktree.sh env` prints the names and hosts in a repo's local config files and no other values, so an agent needn't open
them, which a hook that protects `.env` blocks. `create` now also copies ignored `*.properties`, `application*.yml` and
`appsettings*.json` files.

## 2027-01-01: Tests run on every pull request

GitHub Actions runs the test suite on Linux with the oldest supported Node, and on macOS with its Bash 3.2. Nothing
changes for users.

## 2027-01-01: One skill to start from

`/tightloop` takes a request in your own words, looks up where the feature stands and runs the right skill. Every
skill now ends with a `Next:` line that says what to do or run (ADR 0008, amends 0001).

## 2027-01-01: Skills say when to use them

The descriptions of `worktree`, `build` and `qa` name the tightloop plan they need, so ordinary build or test requests
shouldn't start them. `build` has a template for a project's first ADR, and says how to mark merges without GitHub.

## 2027-01-01: One pull request per repo by default

`/tightloop:spec` now plans one phase, so a feature is one pull request in each repo it touches. It proposes stacked
phases only for a diff too big to review at once or a part worth merging alone, and says why (ADR 0007, amends 0002).

## 2026-12-31: Also for Codex, OpenCode and orchestrators

All four skills install in Codex and OpenCode, without the guard hook. `--managed` lets a program run the loop itself and
read a JSON report; `docs/contract.md` describes it.

## 2026-12-31: From an approved plan to pull requests

`/tightloop:build` works through a plan's phases until their pull requests are open, and `/tightloop:qa` tests each phase
independently. Phases are stacked, and restacked after a merge. A guard hook keeps the build on its own branches and in its
own folder; it needs `node` (ADR 0004, 0006).

## 2026-12-31: Every feature gets its own folder

`/tightloop:worktree` makes a folder with a worktree of every repo a plan touches, its own ports and its own databases,
and removes all of it again. It needs `git` and `jq`. Each repo gets a `scripts/worktree-env.sh` on first use.

## 2026-12-31: Features can be planned

`/tightloop:spec` researches a request, asks what matters, and writes a plan with acceptance criteria, phases, mockups
and ADR drafts for approval. For Claude Code; `worktree`, `build` and `qa` follow (ADR 0001–0005).
