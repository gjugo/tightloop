---
name: tightloop
description: The entry point of tightloop. Finds out where a feature stands and runs the right skill of spec, worktree, build and qa. Use when the user describes a feature to add or a bug to fix without naming a skill, or asks to continue one, for its status, or what to do next.
argument-hint: "<what you want, in your own words>"
---

# tightloop

The user says what they want; you find the right skill and run it. You do none of its work yourself: load that skill and
follow it, and do not replace it with your own version of its steps.

## 1. See where things stand

- In a feature folder (it or a parent has `.tightloop.json`): the feature is that one. Read `status` and the phases in its
  `docs/work/<id>/plan.md`, in the home repo.
- Anywhere else: read the frontmatter of `docs/work/*/plan.md`, and run the `worktree` skill's `list`, which also shows
  plans that have moved to a feature folder.

Look only as far as the request needs. For a clearly new feature, go straight to `spec`, but not inside a feature folder:
its checkouts belong to that feature. There, give the command for the home repo's own checkout, which is the `source` of
the `home` repo in `.tightloop.json`: `cd <source> && claude "/tightloop:spec <their words>"`.

## 2. Choose

| The user wants | and the plan is | Then |
|---|---|---|
| something new, or a bug fixed | not there yet | `spec <their words, unchanged>` |
| to go on, or to change the plan | `draft`, or any plan to change | `spec <id>` |
| to go on | `approved`, without a folder | `worktree create <id>` |
| to go on | `approved` with a folder, `building`, `qa` or `blocked` | `build <id>` |
| review comments handled, or to go on after a merge | `done`, or a phase has pull requests | `build <id>` |
| it tested again | built | `qa <id> <phase>` |
| it cleaned up | everything merged, or given up | `worktree remove <id>` |
| to know the status, or what is next | any | no skill: one line per feature with its status and its next step |

- Say in one line what you chose and why, then run it. Don't ask for permission to start a skill.
- Ask only when the request fits several features or rows, and name them.
- **`build` and `qa` run in the feature folder.** From anywhere else, don't run them: give the command that starts a fresh
  session there, `cd <folder> && claude --permission-mode auto "/tightloop:build <id>"`, or for another agent the folder and
  the skill to ask for.
- A question, or a change too small for a plan such as a typo, needs no skill. Say so, and handle it as usual.

Never skip a gate to get further: only the user approves a plan, and `worktree remove` needs their request.

## 3. Afterwards

The skill ends with its next step. If that is another skill in this same session and the user has agreed to it, go on with
it. Otherwise leave its `Next:` line as the last thing the user sees.
