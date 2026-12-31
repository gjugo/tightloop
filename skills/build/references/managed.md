# Managed mode

An orchestrator runs the loop and has made the environment. You do one build step, then report. Don't ask anything.

Its prompt gives you: the plan (a path or its text), the phase if there are several, the repos' folders, the branch, the
base, and how to run the project. What it says goes before `SKILL.md`.

- **Do:** the phase's tasks (step 1), the review (step 3) with `<base>...HEAD` as the range, and the changelog entry
  (step 6). When the task is to fix a failed QA round or a review, do only that, and review the fix.
- **Don't:** use `worktree.sh`, `stack.sh` or `check.sh`, call the `qa` skill, bring in the base branch, or run whole test
  suites unless the prompt asks for it. Do run the tests of what you changed.
- **Plan file:** keep the checkboxes current only if you were given a path that you may write to.
- **ADR drafts:** number them with the next free number in the target repo's `docs/adr/`.
- **Pull requests:** push the given branch and open one per changed repo against the given base, unless the prompt says
  that the orchestrator does it.
- **When stuck:** push what you have, open drafts, and report `done: false` with what is missing.

The final message is a short summary, then this report as the last `json` code block:

```json
{
  "prs": [{ "repo": "owner/api", "url": "https://github.com/owner/api/pull/12" }],
  "mergeOrder": ["owner/api", "owner/ui"],
  "summary": "what was built and how it was verified",
  "assumptions": ["…"],
  "decisions": [{ "what": "a choice that the diff doesn't show", "why": "…" }],
  "review": [{ "check": "/code-review high --fix", "result": "3 findings, 3 fixed" }],
  "done": true
}
```

`review` lists every review step and test run, a skipped one with the reason.
