# Managed mode

An orchestrator runs the loop and has checked out the code. You do one QA round, then report. Don't ask anything.

Its prompt gives you: the acceptance criteria (a plan or an issue), the repos' folders, the base to compare with, how to
run the project, and the folder to write to. What it says goes before `SKILL.md`: extra checks it asks for are part of
your round, and it decides whether you run the test suites.

- There is no `.tightloop.json` and no `refs/tightloop/…`. Compare the criteria with an approved version only if you were
  given one.
- Write `qa.md` in the given folder, in the form of `report-template.md`. Without a phase, the heading is `## Round 1`.
- Nothing in the repos changes, not even documents.

The final message is a short summary, then this report as the last `json` code block. `verdict` is the one in `qa.md`.

```json
{
  "verdict": "pass",
  "summary": "two or three sentences",
  "acceptance": [{ "criterion": "AC1 A saved filter is still there after a reload", "met": true, "how": "…" }],
  "checks": ["what you checked besides the criteria"],
  "commands": ["the commands you ran"],
  "problems": [{ "repo": "owner/ui", "what": "what is wrong, with the steps", "fix": "how it could be fixed" }],
  "screenshots": [{ "caption": "one per screenshot, in the order you took them" }],
  "security": { "findings": [], "notTested": [] }
}
```

Fill `security` in the form that the prompt describes, and leave it empty if it asks for no security review.
