# Architecture decision records

One file per decision, named `NNNN-short-title.md` and numbered from `0001`. The title states the decision.

Write one when there was a real alternative and the choice is hard to reverse or affects code beyond one feature. Do not
rewrite an accepted record: add a new one that amends or supersedes it, and change only the old one's status line.

## Template

```markdown
# NNNN: Title that states the decision

- Date: YYYY-MM-DD
- Status: proposed | accepted | amends NNNN | superseded by NNNN

## Context

What is the problem, and what limits the choice?

## Decision

What do we do?

## Alternatives

What else was considered, and why not?

## Consequences

What gets easier, what gets harder?
```
