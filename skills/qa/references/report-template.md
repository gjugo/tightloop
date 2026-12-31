# Report template

`docs/work/<id>/qa.md` starts with `# QA: <title of the plan>`. Add each round at the end, and never change earlier ones.

```markdown
## Round 1, phase 2

- Verdict: fail
- Code: api@1a2b3c4 ui@5d6e7f8

| Criterion | Met | Evidence |
|---|---|---|
| AC3 | no | Opened the shared link as the invited user at 390×844: the page stays empty |
| AC4 | yes | `GET /filters/7` as another user: 404, body `{"error":"not_found"}` |

### Problems

1. **AC3: a shared filter doesn't open on a phone.** [ui]
   Steps: log in as the invited user, set the window to 390×844, open `/f/7`.
   Expected: the filter with its three conditions. Got: an empty page, and in the console `TypeError: …`.

### Notes

The sidebar was checked at both sizes. Nothing else.
```

A script reads these lines, so keep their form:

- `## Round <n>, phase <p>`: rounds are counted per phase. For the whole feature: `## Round 2, phase 3, whole feature`.
- `- Verdict: pass` or `- Verdict: fail`.
- `- Code:` **every** repo in the feature folder as `name@commit`, with the names from the folder's `AGENTS.md` and
  `git rev-parse --short HEAD` in each. This is the code you tested.

Leave out Problems and Notes when there are none.
