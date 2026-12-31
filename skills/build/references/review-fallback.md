# Review without built-in commands

For agents that lack a review command the project names. Each step is one fresh subagent that did not write the code. Give
it the repo, the range (`<fork>...HEAD`), the project's `AGENTS.md`, and the text below; not your own view of the change.
Without subagents, do the steps yourself, one at a time, reading the diff from the start each time.

Run them in this order. Check each finding against the code before you fix it.

## Simplify

> Read the diff of this range. Find code that repeats something the project already has, is more complicated than its job
> needs, does needless work, or is at the wrong level. Apply the simplifications that keep the behaviour the same, and run
> the tests of what you touched. Don't look for bugs. Report what you changed.

## Code review

> Review the diff of this range for bugs: wrong results, unhandled errors and edge cases, races, broken callers, missing
> tests for new logic, and broken rules of the project's `AGENTS.md`. Read the code around the diff, not only the diff. For
> each finding give the file and line, the input or state that goes wrong, and the fix, worst first. No style remarks. Say
> so if you find nothing.

By level: `low` reports only what is certain. `medium` also checks every caller of what changed. `high` adds a second
reviewer who looks only at data, state changes and contracts between repos. `xhigh` adds a third for authorization, money
and personal data, and has every finding confirmed by one who didn't report it.

## Security review

> Review the diff of this range for vulnerabilities it adds: missing authentication or object-level authorization,
> injection, mass assignment, cross-site scripting, server-side requests to addresses users control, secrets in code or
> logs, and unsafe defaults. For each, give the attack step by step. Report only what an attacker can really use.
