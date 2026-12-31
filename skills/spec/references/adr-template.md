# ADR template

Copy the block below to `docs/work/<id>/adr/<slug>.md`. The rules after it are not part of the record.

```markdown
# Rate limits are counted in Postgres

- Date: YYYY-MM-DD
- Status: proposed
- Phase: 1

## Context

What is the problem, and what limits the choice?

## Decision

What do we do?

## Alternatives

What else was considered, and why not?

## Consequences

What gets easier, what gets harder?
```

## Rules

- The title states the decision, so the list of titles is usually enough to read. The slug is a short form of it.
- A draft has no number in its title or file name. The build adds both: `docs/adr/0008-<slug>.md` and
  `# 0008: <title>`.
- Status: `proposed`, `accepted`, `amends NNNN` or `superseded by NNNN`. An accepted record that amends another says
  `accepted, amends NNNN`.
- An accepted record is never rewritten. A new one amends or replaces it, and only the old one's status line changes.
  Name that change in the draft's Decision, so the build can make it.
- `Phase` is the phase whose pull request brings the record. The build removes the line.
- The record belongs in the repo it governs. When it covers several repos, it goes in the home repo. If it isn't the
  home repo, add the line `- Repo: <name>` to the draft; the build removes it.
- Half a page is enough. Write the alternatives you really considered.
