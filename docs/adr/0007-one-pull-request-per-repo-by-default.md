# 0007: One pull request per repo is the default, stacks are the exception

- Date: 2027-01-01
- Status: accepted, amends 0002

## Context

ADR 0002 stacks the pull requests of a big feature. Every merge or change low in a stack means restacking what is above
it, and squash merges make that fragile. This pays off when several people review, or when slow reviews would stop the
build. With one reviewer, and an agent that builds the whole feature in one run, it mostly costs.

## Decision

A plan has one phase, and so one pull request per touched repo, whatever the size of the feature. `spec` proposes several
phases only when the diff would be too big to review at once, or when a part is worth merging on its own. The plan gives
the reason, and the user decides when approving it. Several phases are still stacked as in ADR 0002.

## Alternatives

- **Stacks for every big feature**, as before. Smaller reviews, but restacking also where nobody needs it.
- **One pull request at a time into the base branch.** No stack, but the build waits for every merge.
- **Phases merged into a feature branch, then one pull request to the base branch.** The feature branch drifts from the
  base branch, and the last pull request repeats the earlier ones.
- **No stacks at all.** `stack.sh` would become much simpler, but a very big feature would have no way to be split.

## Consequences

Most features need no restacking after a merge. Pull requests get bigger; a task is one commit, so they can be reviewed
commit by commit. The stacking code stays for the exceptions. If real features don't use it, it can go.
