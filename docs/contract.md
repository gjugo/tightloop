# Contract

What the skills and an orchestrator can rely on. For people who change tightloop or build on it: skills can't read this
file at run time, because some installers copy only the skill folders. When something here changes, change the skill's
own `references/` in the same commit.

## Files

```
docs/work/<id>/              in the home repo; <id> = YYYY-MM-DD-slug
  plan.md                    the plan and its state
  qa.md                      QA report, all rounds
  mockups/*.html
  adr/<slug>.md              ADR drafts, without a number
docs/adr/NNNN-<slug>.md      final ADRs, in the repo they govern
CHANGELOG.md                 in every repo
tightloop.json               only in projects with several repos
scripts/worktree-env.sh      in every repo that needs ports, databases or setup
```

The **home repo** holds `docs/work/` and `tightloop.json`. There is no shared index: each plan holds its own status.

### `tightloop.json`

| Field | Meaning |
|---|---|
| `repos[].name` | Short name, used in the plan's tasks |
| `repos[].path` | Path to the checkout, relative to this file |
| `repos[].base` | Branch that pull requests target |
| `repos[].env` | Environment script, relative to that repo; optional |
| `mergeOrder` | Repo names, first to merge first |

## Plan

The format and its rules are in [`plan-template.md`](../skills/spec/references/plan-template.md). Fixed for parsers:

- Frontmatter: `id`, `type` (`feature`, `bug`), `status`, `size` (`S`, `M`, `L`).
- Phases only under `### Phases`, each `#### Phase N: title`. A heading of level 1 to 3 ends the section. At most 12.
- `Depends on:` in each phase. Every number on the line is a phase. Without the line, a phase depends on the one before.
- Criteria: `- AC1 [ui] text`, where the tag is `ui`, `api` or `test`.
- Tasks: `- [ ] T1 Title | repo: … | needs: … | files: … | model: …`, with `[ ]`, `[~]` or `[x]`.

### Status

| Status | Meaning | Set by |
|---|---|---|
| `draft` | Being written or changed | `spec` |
| `approved` | The user approved it; the criteria are frozen | `spec` |
| `building` | Tasks, review or gates are running | `build` |
| `qa` | A QA round is running | `build` |
| `blocked` | Stopped with a question for the user, written in the plan | `build` |
| `done` | QA passed and the last phase's pull requests are open | `build` |

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> approved
  approved --> draft: the user changes the plan
  approved --> building
  building --> qa
  qa --> building: fail, or next phase
  building --> blocked
  qa --> blocked
  blocked --> building: answered
  qa --> done: pass, last phase
```

## `--managed`

For an orchestrator that runs the loop itself. Each skill does one step, writes its files and ends with a report. It
never asks the user. **Not implemented yet.**

| | Standalone | `--managed` |
|---|---|---|
| Questions | Asks the user | Lists them in the report and stops |
| Worktree, ports, databases | `worktree` | The orchestrator's |
| Test gates | `build` runs them | The orchestrator runs them |
| Build and QA loop | `build`, at most 3 rounds | The orchestrator; each skill runs once |
| Branches and landing | Stacked pull requests | The orchestrator gives branch and base, and lands them |
| Work folder | `docs/work/<id>/` | A path given by the orchestrator |
| Result | Files and a short summary | The same, plus a final `json` block |

The report is the last `json` code block of the final message.

| Skill | Fields |
|---|---|
| `spec` | `summary`, `repos`, `ui`, `plan`, `questions` (`question`, `why`, `options` with `label` and `detail`, `recommended`), `images` (`file`, `caption`), `replies`, `mockupsMissing` |
| `build` | `prs`, `mergeOrder`, `summary`, `assumptions`, `decisions`, `review` (`check`, `result`), `done` |
| `qa` | `verdict`, `summary`, `acceptance` (`criterion`, `met`, `how`), `checks`, `commands`, `problems` (`repo`, `what`, `fix`), `screenshots`, `security` |

- `spec` changes nothing in the repos: plan, mockups and ADR drafts go in the given folder. HTML mockups are also
  rendered to PNG, for orchestrators that attach only images.
- `recommended` is the index of an option, or `null`.
- `qa.md` holds the verdict. Read the file, not a retold summary.
