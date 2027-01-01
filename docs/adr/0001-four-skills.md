# 0001: Four skills cover the whole process

- Date: 2026-12-31
- Status: accepted, amended by 0008

## Context

Larger frameworks for coding agents bring dozens of skills and roles. Each description is in the context of every
session, and each step hands its work to the next one through more text. Claude Code already has subagents and review
commands.

## Decision

tightloop has four skills: `spec`, `worktree`, `build` and `qa`. The agent does everything else with what it already
has. State is in files, and scripts do the mechanical work.

## Alternatives

- **Skills for TDD, debugging, brainstorming and orchestration.** They mostly repeat what the models do unasked.
- **One skill for everything.** QA would share the builder's context, and planning would be carried into the build.

## Consequences

Little to learn, and few tokens when idle. A practice that isn't in the four skills has to come from the project's own
`AGENTS.md`. A fifth skill needs a failure that keeps coming back.
