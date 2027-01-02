# tightloop

A small development loop for coding agents. You describe a feature and approve a plan; the rest runs on its own until
there are tested pull requests.

```
/spec ─► you approve ─► /worktree ─► /build ─► gates ─► /qa ─► ADRs + changelog ─► pull requests
                                        ▲        │red     │fail
                                        └────────┴────────┘   max 3 rounds
```

| Skill | Does |
|---|---|
| `tightloop` | Takes what you want in your own words, looks up where it stands, and runs the right one of these |
| `spec` | Researches, asks what matters, and writes a plan with acceptance criteria, phases, mockups and ADR drafts |
| `worktree` | Makes an isolated folder per feature: worktrees of every repo it touches, its own ports and databases |
| `build` | Tasks, review, test gates, QA rounds, documents, and one pull request per repo |
| `qa` | Tests the acceptance criteria in a fresh context, without knowing how it was built |

You are asked only what the agent can't solve. It never merges and never deploys.

## Install

It needs `git`, `jq` and, for pull requests, `gh`. The guard hook in Claude Code also needs `node` 20.11 or later.

**Claude Code** (2.1.295 or later):

```
/plugin marketplace add gjugo/tightloop
/plugin install tightloop@tightloop
```

**Codex:** `codex plugin marketplace add gjugo/tightloop`, then `codex plugin add tightloop@tightloop`.

**OpenCode:** `npx skills add gjugo/tightloop -a opencode`.

From a checkout: `claude --plugin-dir ../tightloop`.

## Use

In your project (Claude Code; other agents name the skills without the prefix):

```
/tightloop Users can save a filter and open it again on any device
```

That is the one to remember. It also takes "continue the saved filters" or "what is next?", and every skill ends with a
`Next:` line. You can also call each skill directly, here `/tightloop:spec`.

To leave out even `/tightloop`, add a line to your project's `AGENTS.md` or `CLAUDE.md`: "Start every new feature and bug fix
with the `tightloop` skill." Without it, the agent may decide to just write the code.

Answer the questions, look at `docs/work/<id>/plan.md` and its mockups, and approve. The skill then offers to make the
feature's folder and prints the command that starts the build there in a fresh session:

```sh
cd ../shop-features/saved-filters && claude --permission-mode auto "/tightloop:build 2026-12-31-saved-filters"
```

After you merged a pull request or asked for changes, run the same command again. It moves the remaining branches onto the
new base and goes on. When everything is merged: `/tightloop:worktree remove 2026-12-31-saved-filters`.
It also brings your checkout to the current `main`, unless you have other work there.

For a big or unclear feature, start the planning session with your strongest model.

**Very big features:** `spec` may propose several phases and says why. Each phase is then its own pull request per repo,
stacked on the one before. You decide when you approve the plan.

**Several repos:** put a `tightloop.json` next to the plans; the first `spec` that needs one writes it
([format](docs/contract.md#tightloopjson)). **Ports and databases:** each repo gets a `scripts/worktree-env.sh`, written
with you on first use.

## Limits, and what you should add

In a feature folder, a hook in Claude Code blocks pushes to other branches, plain force-pushes, merging, edits outside the
folder, and pull requests before QA has passed. It reads command text, so it is a safety net and not a security boundary.
Codex and OpenCode don't have it. The real limits are yours to set:

- branch protection on the base branch,
- no production credentials in the checkouts that worktrees are made from (files named after production or staging
  aren't copied, but an ordinary `.env` or `application.properties` is),
- your agent's own permission rules, for example against deploy commands.

Restacking after a merge needs a force-push to the feature's own branches. `stack.sh` does it with `--force-with-lease`. If
your agent's auto mode refuses, run the command it prints yourself.

On GitHub, turn on "Automatically delete head branches", and let CI run for pull requests to any branch, not only to
`main`. Otherwise stacked ones are merged into old branches or not checked; `stack.sh status` warns about both.

## Project rules

The skills are generic. What is special about your project, such as its commands, conventions and review steps, belongs in
its own `AGENTS.md` or `CLAUDE.md`.

## Documentation

- [Contract](docs/contract.md): files, plan format, statuses, and the interface for orchestrators
- [Decisions](docs/adr/)
- [Changelog](CHANGELOG.md)

## License

[MIT](LICENSE)
