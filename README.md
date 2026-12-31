# tightloop

A small development loop for coding agents. You describe a feature and approve a plan; the rest runs on its own until
there are tested pull requests.

**In development.** Only `spec` exists so far, and only for Claude Code.

| Skill | Does | Status |
|---|---|---|
| `spec` | Questions, research, and a plan to approve | First version |
| `worktree` | An isolated environment per feature, with its own ports and databases | Planned |
| `build` | Tasks, review, tests, QA rounds, pull requests | Planned |
| `qa` | Independent test of the acceptance criteria | Planned |

## Try it

```sh
git clone https://github.com/gjugo/tightloop
cd your-project
claude --plugin-dir ../tightloop
```

```
/tightloop:spec Users can save a filter and open it again on any device
```

The plan is written to `docs/work/<id>/plan.md`, with mockups and drafts of architecture decisions next to it. Nothing
else in the project changes, except `tightloop.json` when a feature spans several repos.

## Project rules

The skills are generic. What is special about your project, such as its commands, conventions and review steps, belongs in
its own `AGENTS.md` or `CLAUDE.md`.

## Documentation

- [Contract](docs/contract.md): files, plan format, statuses, and the interface for orchestrators
- [Decisions](docs/adr/)
- [Changelog](CHANGELOG.md)

## License

[MIT](LICENSE)
