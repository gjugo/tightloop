# Managed mode

An orchestrator runs the loop. You write or revise one plan, then report. Don't ask anything and don't wait for approval.

Its prompt gives you: the request, the repos' folders, and the folder to write to. For a revision, also the last version
with the answers and comments to it. What it says goes before `SKILL.md`.

- **Files:** only in the given folder: `plan.md`, `mockups/` and `adr/`. Change nothing in the repos, no `tightloop.json`
  either. The status stays `draft`.
- **Questions:** what you would ask the user goes in the report's `questions`. Write the plan for your recommended answers,
  and leave the `### Open questions` section out: the orchestrator adds it from the list.
- **Mockups:** also render each HTML file to a PNG at 1440×900 and 390×844, for orchestrators that show only images. If
  that isn't possible, describe the layout in the plan and set `mockupsMissing`.

The final message is a short summary, then this report as the last `json` code block:

```json
{
  "summary": "one sentence",
  "repos": ["api", "ui"],
  "ui": true,
  "plan": "### Summary\n…",
  "questions": [
    {
      "question": "Should a filter be shared by link or by invitation?",
      "why": "It decides who can open it.",
      "options": [{ "label": "By invitation", "detail": "needs an account" }, { "label": "By link" }],
      "recommended": 0
    }
  ],
  "images": [{ "file": "/absolute/path/filters-desktop.png", "caption": "Proposed: filters, desktop" }],
  "replies": [{ "comment": 2, "answer": "…" }],
  "mockupsMissing": false
}
```

- `plan` is the whole plan from `### Summary` on, without the frontmatter and the title.
- `questions`: `recommended` is an index of `options`, or `null`. A question without `options` is answered in free text.
- `replies` answers comments on the last version by their number. `[]` when there were none.
