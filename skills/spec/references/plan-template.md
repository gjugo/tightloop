# Plan template

Copy the block below to `docs/work/<id>/plan.md`. The rules after it are not part of the plan.

````markdown
---
id: 2026-12-31-saved-filters
type: feature
status: draft
size: L
---
# Saved filters

### Summary
Two or three sentences in plain words: what will be different, and for whom.

### Approach
How it works end to end, and why this way rather than the obvious alternative.

```mermaid
flowchart LR
  ui["Filter bar"] --> api["POST /filters"] --> db[("saved_filter")]
```

### Acceptance criteria
- AC1 [ui] A saved filter is still there after a page reload
- AC2 [api] Another user's filter returns 404
- AC3 [ui] A shared filter opens for the invited user

### Phases

#### Phase 1: Save and load filters
Depends on: none
Covers: AC1, AC2
- [ ] T1 Migration and entity | repo: api | needs: - | files: src/filter/ | model: opus
- [ ] T2 Endpoints | repo: api | needs: T1 | files: src/filter/ | model: opus
- [ ] T3 Translations | repo: ui | needs: - | files: src/i18n/ | model: sonnet

#### Phase 2: Share filters
Depends on: Phase 1
Covers: AC3
- [ ] T4 Share dialog | repo: ui | needs: - | files: src/share/ | model: opus

### API and data
Endpoints, fields, migrations, and who may call what.

### UI
Screens and their states: loading, empty, error, mobile. Refers to `mockups/`.

### Decisions
ADRs: rate-limits-in-the-database (new), 0007 (amended)
- Two phases: saving filters is useful without sharing and can be merged first.
- Small choices that need no ADR, each with its reason.

### Risks and out of scope
What could break, what needs care in review, and what this does not do.

### Open questions
1. A question, its options and the recommended one.
````

## Rules

**Frontmatter**
- `type`: `feature` or `bug`. `size`: `S`, `M` or `L`.
- `status`: `draft`, `approved`, `building`, `qa`, `blocked` or `done`. Planning sets only the first two.

**Headings**
- Keep the levels: `###` for sections and `#### Phase N: title` for phases, numbered from 1. Tools read phases only from
  `### Phases`, and any heading of level 1 to 3 ends that section.
- Leave out a section that has no content. Always keep Summary, Acceptance criteria, Phases and Decisions.
- For a bug, Approach says what is wrong, what causes it, and how the fix works.

**Acceptance criteria**
- The tag says how it is tested: `[ui]` in a browser, `[api]` by request, `[test]` by an automated test, for what can't
  be seen from outside.
- IDs are never reused or renumbered after approval.

**Phases**
- One, unless there is a reason to split; then the reason is a line under Decisions. At most 12.
- `Depends on:` names phases only (`none`, `Phase 1`, `Phase 1, Phase 2`), because every number on that line is read as
  a phase. Put a reason on the next line.
- `Covers:` lists criteria. Every criterion is covered by exactly one phase.

**Tasks**
- One line each: `- [ ] T1 Title | repo: api | needs: - | files: src/filter/ | model: opus`
- `[ ]` pending, `[~]` in progress, `[x]` done. Numbers run on across phases.
- `repo` is a name from `tightloop.json`, or the repo's folder name when there is only one. `needs` lists task IDs or
  `-`. `files` lists the paths the task changes. `model` is `opus` or `sonnet`.

**ADRs line**
- `ADRs: <slug> (new), NNNN (amended), NNNN (superseded)`, or `ADRs: none, nothing in the architecture changes`.

**Changelog line**
- Only for a repo that has no `CHANGELOG.md` to write by hand: `Changelog: <repo> uses changesets`, under Decisions.

**Diagrams**
- Mermaid with real names and at most about 15 nodes. Put labels in quotes. Overview: `flowchart`. Request flow:
  `sequenceDiagram`. States: `stateDiagram-v2`.
