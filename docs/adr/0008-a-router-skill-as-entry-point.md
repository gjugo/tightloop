# 0008: A router skill is the entry point

- Date: 2027-01-01
- Status: accepted, amends 0001

## Context

With four skills the user has to know which one comes next, and in which folder. The state is already in the plan's status
and the feature folder, so an agent can look it up.

## Decision

A fifth skill, `tightloop`, takes a request in the user's own words, reads where the feature stands, and runs `spec`,
`worktree`, `build` or `qa`. It does none of their work and skips no approval. Every skill ends with a `**Next:**` line.
The four skills can still be called directly, and orchestrators call only those.

## Alternatives

- **Only the `Next:` lines.** Enough in the middle of a feature, but not for starting one or coming back to it later.
- **Only better descriptions**, so that the agent picks one of the four itself. It wouldn't look at the plan's status first.
- **The router builds too, in the same session.** One command for everything, but planning would be carried into the build,
  and the guard hook works only in a session started in the feature folder.

## Consequences

One thing to remember. One more description is in every session, and it is broad: it can also start for a request that needs
no plan, which the skill then says. The router repeats the statuses of the contract and changes with them.
