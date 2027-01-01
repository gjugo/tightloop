---
name: worktree
description: Create, list or remove the isolated folder of a tightloop plan, with its own worktrees, branches, ports and databases. Use when a plan is approved and needs its folder, or to find or clean up a feature's folder.
argument-hint: "create <id> | list | remove <id>"
---

# worktree

A script does the work: `scripts/worktree.sh` in this skill's folder. Run it by its full path. It needs `git` and `jq`.

| Command | Where | Does |
|---|---|---|
| `create <id>` | the home repo | Makes the folder for an approved plan and prints its path. Run it again to continue after an error |
| `list` | anywhere | Every feature with its status, branches, port offset and folder |
| `remove <id>` | outside the folder | Drops the feature's databases, worktrees and pushed branches |
| `approve` | the feature folder | Commits a plan that the user changed and approved again |

The folder is `<home repo>-features/<slug>/` next to the home repo. It holds a worktree of every repo the plan touches,
in the same relative layout as the user's checkouts, and an `AGENTS.md` with the repos, ports and commands. `create`
moves the plan into it and commits it as the feature's first commit.

## Create

**First use in a repo.** Look whether each repo the plan touches has `scripts/worktree-env.sh` (or the `env` path from
`tightloop.json`). If one is missing and the repo needs ports, databases, installed packages or local files:

1. Find out what running it takes: its README, compose file, package scripts, `.env.example` and the names (not the
   values) in its local env files.
2. Write the script from `references/env-template.sh` in this skill's folder. Keep `up` and `down` safe to run twice.
   Create databases only with the given prefix, and drop only those.
3. Look at the hosts in the env files that get copied (`.env`, `.env.*`, `.envrc`; files named after production or
   staging are left out). If one points to a remote database or a live service, let `up` replace it with a local or a
   test value, or ask the user.
4. Show the script to the user, and go on when they agree. It is committed with the feature.

A repo that needs nothing gets no script.

Then run `create`. If the environment script fails, read its message, fix the script in the feature folder, and run
`create` again.

## Remove

`remove` refuses when there are uncommitted changes or commits that were never pushed, and lists them. Show the user the
list. Use `--force` only when they ask for it after seeing it: it discards uncommitted changes, and keeps branches with
unpushed commits.

## Next step

Always end with what the user does now, on a line that starts with `**Next:**`:

- After `create`: start the build in a fresh session. With another agent than Claude Code: start it in that folder and ask
  for the `build` skill with the id.

  ```sh
  cd <folder> && claude --permission-mode auto "/tightloop:build <id>"
  ```

- After `approve`: the same command, to build what changed.
- After `list`: the step for each feature. `approved`, `building` or `qa`: the same command. `blocked`: answer the question
  in its plan, then the same command. `done`: merge its pull requests, then the same command, or `remove` when all are merged.
- After `remove`: nothing is left to do for this feature; `/tightloop:spec <what to build>` starts another. If it refused:
  what to push, commit or merge first.
