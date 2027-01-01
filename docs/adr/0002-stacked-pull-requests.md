# 0002: Big features become stacked pull requests

- Date: 2026-12-31
- Status: accepted, amended by 0007

## Context

A big feature in one pull request is hard to review. Waiting for each part to be merged before starting the next stops
the build until a person has time.

## Decision

A plan is split into phases, and a phase is one pull request per touched repo. Each pull request targets the branch of
the previous phase that touched the repo, or the base branch. All phases are built one after the other in the feature's
one worktree, without waiting for merges. Small and medium features have one phase.

## Alternatives

- **One pull request per feature.** Simplest, but too much to review for big features.
- **Separate pull requests to the base branch.** Later phases need the code of earlier ones, so each would have to wait
  for a merge.

## Consequences

Reviews stay small and the build never waits. After a merge or a requested change, the remaining branches must be
restacked, also after squash merges, and this needs force-pushes to the feature's own branches. CI that runs only for
pull requests to the base branch doesn't run on the upper ones.
