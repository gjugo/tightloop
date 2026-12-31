# 0003: Orchestrators use a general `--managed` mode

- Date: 2026-12-31
- Status: accepted

## Context

The skills should work for a person in a terminal and as steps of a program that already has its own worktrees, gates
and landing. That program can't answer questions during a run and needs a result it can parse.

## Decision

Each skill takes `--managed`. It then does its one step, asks nothing, uses the paths and branches it is given, and ends
with a JSON report. The [contract](../contract.md) describes files and fields. tightloop names no orchestrator, and
rules that only one of them needs stay there.

## Alternatives

- **A fork or separate skills for the orchestrator.** Both copies would have to be kept in step.
- **An integration with one particular orchestrator.** Its rules would end up in a public library that others use.

## Consequences

One set of skills for both uses. The plan format and the report fields are now an interface: changing them can break an
orchestrator, so orchestrators should pin a version.
