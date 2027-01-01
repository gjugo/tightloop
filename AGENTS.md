# tightloop

A small library of development skills for coding agents. The repo root is the plugin.

## Rules

- **Four skills and a router:** `spec`, `worktree`, `build`, `qa`, and `tightloop`, which only picks one of them. Don't add
  one without an ADR.
- **Every skill ends with the next step:** a `**Next:**` line with the command to copy, except with `--managed`.
- **Generic:** nothing about a particular project or orchestrator in `skills/` or `hooks/`.
- **Each skill folder works alone.** It never reads `docs/contract.md` or another skill's files at run time.
- **Short:** a `SKILL.md` stays under about 150 lines, and details go in `references/`. Descriptions are one to three
  short sentences, because every session loads them.
- **Portable:** the body uses only what Claude Code, Codex and OpenCode all understand. Claude-only frontmatter is fine
  if the skill still works without it. No `` !`command` `` injection and no top-level `bin/`.
- **Scripts do mechanical work**, not models. Every script has tests.
- `docs/contract.md` is the interface for orchestrators. Change it together with the skill it describes.

## Records

- Architectural decisions go in `docs/adr/`, by the rules in its README.
- Every pull request adds a dated entry of 2–3 lines at the top of `CHANGELOG.md`.
- A pull request that changes `skills/` or `hooks/` raises `version` in `.claude-plugin/plugin.json`. Without that,
  installed copies don't update.

## Check

- `node --test hooks/*.test.mjs tests/*.test.mjs` must pass. The tests use throwaway repos and a stand-in for `gh`.
  GitHub Actions runs them on every pull request.
- `claude plugin validate .` must pass. The warning about `CLAUDE.md` is expected (ADR 0005).
- `claude --plugin-dir .` loads the plugin from this checkout.

## Review

1. `/simplify`, first, because it rewrites code.
2. `/code-review <level> --fix`: `low` for text and configuration, `medium` for a skill or script, `high` for the guard
   hook, `stack.sh` and the contract.
3. `/security-review` when a script or hook changes. Otherwise skip it and say so.
4. Tests of the changed scripts.
