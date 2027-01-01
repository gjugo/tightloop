---
name: spec
description: Plan a feature or bug fix before any code is written. Asks the questions that matter, researches, and writes a plan to approve. Use when the user wants to plan or spec a change.
argument-hint: "<what to build, or the id of an existing plan>"
---

# spec

Turn a request into an approved plan. The plan file is the whole handover: a fresh session with none of this
conversation builds from it, and an independent tester checks the result against its acceptance criteria.

You write only inside `docs/work/<id>/`. Don't change code, commit, or create branches.

With `--managed` in the arguments, read `references/managed.md` in this skill's folder first; it replaces the parts about
questions, files and approval.

## 1. Start

- **New request:** the id is today's date and a short slug, `2026-12-31-saved-filters`. Work in the home repo: the one
  the session is in, or the one with `tightloop.json`.
- **Existing id:** read `docs/work/<id>/plan.md` and continue from its status. A `draft` goes on where it stopped. For
  an `approved` plan, change only what the user asks for, set it back to `draft`, and get approval again. If it
  isn't in this checkout, it has moved to its feature folder (the `worktree` skill's `list` shows it). Change it there,
  after telling the user what is already built, with the lowest phase checked out that isn't merged. Run that skill's
  `approve` once they approve again.
- Don't read plans of other features with status `done` unless the user asks.

Read the project's `AGENTS.md` or `CLAUDE.md`. If there is a `docs/adr/`, list the title and status of every record,
then open only the ones this request touches.

**Several repos:** if the change needs code in more than one repo and the home repo has no `tightloop.json`, write one
and ask the user to confirm it. Paths are relative to the file:

```json
{
  "repos": [
    { "name": "api", "path": "../shop-api", "base": "main", "env": "scripts/worktree-env.sh" },
    { "name": "ui", "path": "../shop-ui", "base": "main", "env": "scripts/worktree-env.sh" }
  ],
  "mergeOrder": ["api", "ui"]
}
```

## 2. Research

Find the real files, endpoints, tables, components and tests the change touches, and name them in the plan. Give broad
searches (code, library documentation, web) to subagents that return a short summary. Look up a handful of known files
yourself. For a bug, find the cause first, and reproduce it when that is cheap.

## 3. Ask

Ask only when the answer changes the plan. Look up what the code or the documentation can tell you, and decide what has
an obvious default; write that choice under Decisions.

Ask related questions together. Give each one its options, what each option means for the result, and your
recommendation. If an answer contradicts an accepted ADR, say so before going on.

## 4. Write the plan

Read `references/plan-template.md` in this skill's folder and write `docs/work/<id>/plan.md` with `status: draft`.

Choose the size first, because it decides how much to write:

| Size | Typical | Plan |
|---|---|---|
| `S` | a fix, a small addition | half a page, one phase, no diagrams, only sections with content |
| `M` | an ordinary feature | one phase, a diagram only if words explain it badly |
| `L` | a big feature, or several slices | one phase, or several if there is a reason to split |

- **Phases:** the default is one, so one pull request per repo, reviewed commit by commit. Propose several only when the
  diff would be too big to review at once, or when a part is worth merging on its own. Each then leaves the product
  working, and they become stacked pull requests. Give the reason under Decisions. Never split by repo.
- **Tasks:** one task is one commit. Tasks that can run in parallel must not touch the same files or migrations. Mark
  a task `sonnet` only when it is mechanical, such as translations, copy or renames.
- **Acceptance criteria:** what a user or caller can observe, not how it is built. Each has an ID, can fail, and says
  how it is tested. Cover the failure cases that matter: no permission, empty, invalid, not found.
- **Mockups:** only for screens that change. One self-contained HTML file per screen in `mockups/`, built with the
  project's real design tokens and real labels, working at desktop and mobile width. Look at it in a browser if you
  can. The builder reuses this markup.

## 5. Record the architectural decisions

Write an ADR draft when there was a real alternative **and** the choice is hard to reverse or affects code beyond this
feature: a new dependency or service, where data lives, an auth model, an API contract between repos.

Use `references/adr-template.md` in this skill's folder. Save it as `docs/work/<id>/adr/<slug>.md`, status `proposed`,
without a number: parallel features would take the same one, so the build numbers it just before the PR. Its `Phase` is
the one that puts the decision into the code.

The plan always has an `ADRs:` line under Decisions, also when there are none.

## 6. Get approval

Read the plan once as the builder who knows nothing else, and fix what is missing or vague. Check that every criterion
is covered by a phase, and that every phase has a `Depends on:` line.

Then show the user the path of the plan and a short summary: the approach, the phases, the acceptance criteria, the
decisions you made for them, and the mockups to open. With several phases, say why and that one is possible too. Take
changes until they approve.

Approval must be explicit. An answer to a question, or a change request, is not approval. When the user approves:

1. Resolve everything under Open questions, or remove the section.
2. Set the plan to `status: approved` and the ADR drafts to `accepted`.

From now on the acceptance criteria are frozen: only the user changes them.

## 7. Next step

Always end with one line that starts with `**Next:**` and says what the user does now (not with `--managed`):

- Waiting for answers or approval: answer, ask for changes, or say "approved".
- Approved: offer to make its folder with the `worktree` skill, `/tightloop:worktree create <id>`, and run it if they agree.
- Stopped before that: `/tightloop:spec <id>` goes on with this plan.

Outside Claude Code, name the skill and the id instead of the command. Don't start building in this session: the build
runs in a fresh one in that folder, so this conversation isn't carried along.
