#!/usr/bin/env bash
# Is a phase ready for its pull requests? Prints what is missing and exits 1. Run it inside the feature folder.
#   check.sh [phase]      everything; without a phase, the one checked out in the home repo
#   check.sh --after-qa   only: QA wrote its report and changed nothing else
set -euo pipefail
# shellcheck source=lib.sh
. "$(dirname "$0")/lib.sh"

FAILED=""
bad() { FAILED=1; echo "✗ $*"; }

if [ "${1:-}" = --after-qa ]; then
  for r in $(repos); do
    d="$(dir_of "$r")"
    extra="$(git -C "$d" status --porcelain --untracked-files=all | cut -c4- | { grep -vxF "$WORK/qa.md" || true; })"
    [ -z "$extra" ] || bad "$r: QA changed $(echo "$extra" | tr '\n' ' ')"
  done
  [ -z "$FAILED" ] || exit 1
  echo "✓ QA changed nothing but its report"
  exit 0
fi

PHASE="${1:-$(git -C "$HOME_DIR" branch --show-current | sed -nE "s|^$PREFIX-([0-9]+)\$|\1|p")}"
[[ "$PHASE" =~ ^[1-9][0-9]*$ ]] || die "which phase? check.sh <phase>"
[ "$PHASE" -le "$(phase_count)" ] || die "the plan has no phase $PHASE"
BRANCH="$PREFIX-$PHASE"
[ "$(git -C "$HOME_DIR" branch --show-current)" = "$BRANCH" ] || die "$BRANCH is not checked out in $HOME_NAME; run: stack.sh start $PHASE"

# 0. everything is committed, and the criteria are the ones the user approved
for r in $(repos); do
  [ -z "$(git -C "$(dir_of "$r")" status --porcelain)" ] || bad "$r: uncommitted changes"
done
criteria() { awk '/^#{1,3} /{ on = /^### Acceptance criteria/; next } on && NF { sub(/[ \t]+$/, ""); print }'; }
approved="$(git -C "$HOME_DIR" show "refs/tightloop/$SLUG:$WORK/plan.md" 2>/dev/null | criteria)"
[ -n "$approved" ] || bad "no approved acceptance criteria found (refs/tightloop/$SLUG)"
[ "$approved" = "$(criteria <"$PLAN")" ] || bad "the acceptance criteria differ from the approved plan; only the user may change them"

# 1. tasks
tasks="$(phase_text "$PHASE" | grep -E '^- \[.\] T[0-9]+ ' || true)"
[ -n "$tasks" ] || bad "phase $PHASE has no tasks"
while IFS= read -r t; do
  case "$t" in '' | '- [x] '*) ;; *) bad "not done: $(echo "$t" | sed -E 's/^- \[.\] //; s/ \|.*//')" ;; esac
done <<<"$tasks"

# 2. QA passed for this code; only the documents that come after QA may differ
AFTER_QA=(. ':(exclude)docs/work' ':(exclude)docs/adr' ':(exclude,glob)**/CHANGELOG.md')
round="$(awk -v p="$PHASE" '/^## Round /{ on = ($0 ~ ("phase " p "([^0-9]|$)")); if (on) text = "" } on { text = text $0 "\n" } END { printf "%s", text }' "$HOME_DIR/$WORK/qa.md" 2>/dev/null || true)"
if [ -z "$round" ]; then
  bad "qa.md has no round for phase $PHASE"
else
  verdict="$(sed -nE 's/^- Verdict: *([a-z]+).*/\1/p' <<<"$round" | head -1)"
  [ "$verdict" = pass ] || bad "the last QA round of phase $PHASE says '${verdict:-nothing}', not pass"
  code="$(sed -nE 's/^- Code: *(.*)/\1/p' <<<"$round" | head -1 | tr ', ' '\n\n')"
  for r in $(repos); do
    d="$(dir_of "$r")"
    sha="$(sed -nE "s/^$r@([0-9a-f]{7,40})\$/\1/p" <<<"$code" | head -1)"
    at="$BRANCH"
    has_branch "$d" "$at" || at=HEAD
    if [ -z "$sha" ]; then
      bad "qa.md doesn't say which commit of $r was tested"
    elif ! git -C "$d" cat-file -e "$sha^{commit}" 2>/dev/null; then
      bad "$r: the tested commit $sha doesn't exist"
    elif ! git -C "$d" diff --quiet "$sha" "$at" -- "${AFTER_QA[@]}"; then
      bad "$r: the code changed after QA: $(git -C "$d" diff --name-only "$sha" "$at" -- "${AFTER_QA[@]}" | head -5 | tr '\n' ' ')"
    fi
  done
fi

# 3. ADRs
for f in "$HOME_DIR/$WORK"/adr/*.md; do
  [ -f "$f" ] || continue
  n="$(adr_phase "$f")"
  [ "${n:-1}" -gt "$PHASE" ] || bad "ADR draft without a number: $(basename "$f")"
done
for r in $(repos); do
  d="$(dir_of "$r")"
  has_branch "$d" "$BRANCH" || continue
  for n in $(adr_numbers "$d" "$BRANCH" | sort | uniq -d); do bad "$r: two ADRs have the number $n"; done
  fork="$(conf "$d" "$BRANCH" fork)"
  for f in $(git -C "$d" diff --no-renames --name-only --diff-filter=A "${fork:-$(base_of "$r")}" "$BRANCH" -- docs/adr | grep -E '/[0-9]{4}-' || true); do
    n="$(basename "$f" | cut -c1-4)"
    git -C "$d" show "$BRANCH:$f" | grep -q "^# $n: " || bad "$r: the title of $f doesn't start with '# $n: '"
    if git -C "$d" show "$BRANCH:$f" | grep -qE '^- Status: *proposed'; then bad "$r: $f is still 'proposed'"; fi
  done

  # 4. the changelog, where the pull request changes more than the feature's own documents
  git -C "$d" diff --quiet "${fork:-$(base_of "$r")}" "$BRANCH" -- "${AFTER_QA[@]}" && continue
  grep -qE "^Changelog: (.*[ ,])?$r([ ,:].*)?$" "$PLAN" && continue # the plan says how this repo does it instead
  git -C "$d" diff -U0 "${fork:-$(base_of "$r")}" "$BRANCH" -- CHANGELOG.md | grep -qE '^\+[^+]' || bad "$r: no new entry in CHANGELOG.md"
done

[ -z "$FAILED" ] || exit 1
echo "✓ Phase $PHASE is ready for its pull requests"
