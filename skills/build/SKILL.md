---
name: build
description: Build an approved tightloop plan from docs/work/ until its pull requests are open. Use when the user wants to build or continue such a plan, or after a merge or requested changes. Not for compiling or running an app.
argument-hint: "<id>"
---

# build

Build the approved plan, phase by phase, without asking the user, until every phase has its pull requests. The plan file
is the state: read it, trust it over your memory, and keep it current. A crashed or repeated run continues from it.
After your conversation was compacted or summarized, read this skill, the plan, and each repo's `git log` and `git status`
again before you go on. Don't ask for a compaction between tasks: the next one often needs the code you just read.

With `--managed` in the arguments, read `references/managed.md` in this skill's folder first; it replaces most of this.

Scripts are in `scripts/` in this skill's folder. Run them by their full path from inside the feature folder.

## Start

1. You must be in the feature folder, which has a `.tightloop.json`. If not, find it with the `worktree` skill's `list`,
   tell the user to start there (`cd <folder>`), and stop.
2. Read the folder's `AGENTS.md`, the plan, and the `AGENTS.md` or `CLAUDE.md` of each repo you will touch.
3. By the plan's status:
   - `draft`: not approved. Stop and say so.
   - `approved`: start with phase 1. After a change of a plan that was already being built: the first unfinished phase.
   - `building` or `qa`: go on with the first phase that isn't finished. Commit or undo what a crash left behind.
   - `blocked`: go on if the user has answered the question; otherwise ask it again and stop.
   - `done`: the work is with the user. Go to "After the pull requests".
4. If any phase already has a pull request, do "After the pull requests" first.

## Each phase

Run `stack.sh start <phase>`: it checks out `<branch>-<phase>` in every repo of the phase, on top of the phase before.
Set the plan's status to `building`.

### 1. Tasks

One task, one commit in its repo, in the order of `needs`. Mark a task `[~]` when you start it and `[x]` when it is
committed; the plan's own changes go in with the home repo's next commit. Before that commit, write down under the plan's
Decisions what later tasks need and the code doesn't show: a choice with its reason, or an approach that failed.

Do most tasks yourself: a new subagent has to read the code again. Use subagents for independent tasks in different
files, and for tasks marked `sonnet`, on that model if your agent can choose one. Write tests with the code they cover.
Before a task's commit, run types and lint, and the tests of what you changed; whole suites wait for the test gates.
Reuse the markup of the plan's mockups.

A decision that wasn't planned and passes the ADR test (a real alternative, and hard to reverse or affecting code beyond
this feature) gets a draft in `docs/work/<id>/adr/<slug>.md`, in the form of the existing records. If there are none, use
the template in `assets/adr-readme.md` in this skill's folder. Leave the number out of the title, set its one
status line to `- Status: accepted`, and add `- Phase: <n>`. Name it in the pull request. If it contradicts the plan or an accepted ADR, stop (see "When
stuck").

### 2. Base branch

Run `stack.sh restack`. If it stops at a conflict, resolve it and run it again. Then renumber migrations whose number or
order collides with new ones, and run them again on the feature's database.

### 3. Review

The review steps that the project's `AGENTS.md` or `CLAUDE.md` names, in their order, once per phase and not per task. If
it names none: simplify, then a code review with fixes, then a security review if the change has attack surface.

Give every review an explicit range, because the branch may stand on earlier phases: the fork point is `git config
branch.<branch>.tightloop-fork`, so review `<fork>...HEAD` in each repo. If a named command doesn't exist in this agent,
or can't take a range, use `references/review-fallback.md`. Commit the fixes.

### 4. Test gates

The project's checks for each touched repo, cheapest first: types and lint, unit, integration, end-to-end. Something red
goes back to step 1, without starting QA. Read the test runner's own summary, not only the exit code.

### 5. QA

Commit everything, set the status to `qa`, and call the `qa` skill with the id and the phase, and nothing else: no hints,
no explanation of the work. In an agent where skills can't run in a fresh context, start a fresh subagent and tell it only
to follow the `qa` skill with these arguments. For the last phase add `whole feature`.

Afterwards run `check.sh --after-qa`, undo whatever it lists, and commit `qa.md`.

- **pass:** go on.
- **fail:** set the status to `building`, fix the problems, each with a test that would have caught it where the project can
  have one, review only the fix, run the gates, and call QA again.

At most 3 rounds per phase. Stop earlier when the same criterion fails twice for the same reason.

### 6. Documents

Only documentation from here on, or QA has to run again.

- `stack.sh adr <phase>` numbers the ADR drafts and moves them to `docs/adr/`. For a record that amends or supersedes
  another, change the old one's status line.
- **Changelog:** one dated entry of 2 to 3 lines at the top of `CHANGELOG.md`, in every repo whose code changed. Say what
  is different for users or operators, and name migrations, new settings and manual steps; no file lists or test counts.
  Say so when users don't see a change yet. For a bug: what was wrong, and who was affected. If the repo has another
  format or generates its changelog, follow that, and add `Changelog: <repo> <how>` to the plan's Decisions.
- After the last phase, set the plan's status to `done`.

Commit.

### 7. Check and pull requests

1. Run `check.sh <phase>`. It must pass. Fix what it names; never work around it.
2. Run `stack.sh push`, then `stack.sh status` for each branch's base and warnings.
3. Open one pull request per repo of the phase: `gh pr create --base <base> --head <branch> --title … --body-file …`. If
   one is open already, update its text. Without GitHub, tell the user which branches are ready.

The text says what changed and why, and has:

- **Review:** each step and its result; a skipped one with the reason.
- **QA:** the verdict, the number of rounds, and a link to `qa.md`.
- **Merge order:** the sibling pull requests, in the order of `mergeOrder`. The home repo merges last when only its
  documents changed. For a stacked one: merge the phase below first, then run the build again.
- **Deviations from the plan**, or "None". New ADRs, highlighted.

Then go on with the next phase. Don't wait for a merge.

At the end, tell the user in a few lines: the pull requests in merge order, the QA result, deviations, and warnings. Add
how to try the feature: the folder, start command and address of each app, from the feature folder's `AGENTS.md`.

## After the pull requests

The user merged something, or asked for changes. Run `stack.sh status` and read the open pull requests' reviews and
comments.

- **The last QA round of an open phase failed:** commit `qa.md`, run `stack.sh start <phase>`, and go on with "fail" in
  step 5, before anything else here.
- **Changes requested:** `stack.sh start <phase>` of that pull request, then the change, a review of it, the gates, a QA
  round, and the existing changelog entry updated, not a second one. A change to an acceptance criterion needs the
  user's own word; then edit the plan in the lowest open phase, so that every phase above gets it, and run the
  `worktree` skill's `approve`.
- **A branch without a pull request**, or one that `stack.sh` says needs a new one: go through step 7 for its phase.
- **Always then:** `stack.sh restack`, the gates again in every phase whose code changed, `check.sh` with a new QA round
  where it asks for one, and `stack.sh push`. It also points the pull requests at their new bases. If force-pushes are
  not allowed in this session, tell the user to run `stack.sh push`, with its full path.
- **Without GitHub:** when the user says that a phase is merged and `stack.sh status` doesn't show it, as after a squash
  merge, run `stack.sh merged <phase> <repo>` before the restack, only for the repos where it is merged.
- **Review comments:** answer each with what you did. Don't resolve or merge anything for the user.
- If `restack` renumbered an ADR, correct the number in the other repos and in the pull request texts.

## Limits

- Never merge, never push to a base branch, never deploy. No requests to staging or production, and no production
  credentials.
- Work only inside the feature folder, with its ports and databases.
- The acceptance criteria are frozen. Only the user changes them.

**When stuck** (QA rounds used up, a contradiction, a missing decision or access): set the status to `blocked`, write the
question with its options and your recommendation under `### Open questions` in the plan, commit, tell the user, and stop.

## Next step

However the run ends, its last line starts with `**Next:**` and says what the user does now, with the command to copy:

- Pull requests open: merge them in order, in a stack only the lowest. Then, or with review comments, `/tightloop:build <id>`
  here again. Everything merged: `/tightloop:worktree remove <id>` from the home repo.
- Blocked: answer the question, then `/tightloop:build <id>`.
- Not approved, or the wrong folder: `/tightloop:spec <id>`, or the `cd` command to the right one.
