# Shared by stack.sh and check.sh: the feature folder's marker, its plan and its branches. Works with Bash 3.2.
# shellcheck shell=bash

die() { echo "$(basename "$0" .sh): $*" >&2; exit 1; }
note() { echo "$(basename "$0" .sh): $*" >&2; }
command -v jq >/dev/null || die "jq is missing; install it first"

FEATURE="$PWD"
while [ "$FEATURE" != / ] && [ ! -f "$FEATURE/.tightloop.json" ]; do FEATURE="$(dirname "$FEATURE")"; done
MARKER="$FEATURE/.tightloop.json"
[ -f "$MARKER" ] || die "not in a feature folder (no .tightloop.json here or above)"
ID="$(jq -r .id "$MARKER")"
SINCE="$(sed -nE 's/^([0-9]{4}-[0-9]{2}-[0-9]{2})-.*/\1/p' <<<"$ID")"
SLUG="$(echo "$ID" | sed -E 's/^[0-9]{4}-[0-9]{2}-[0-9]{2}-//')"
PREFIX="$(jq -r .branch "$MARKER")"
HOME_NAME="$(jq -r .home "$MARKER")"

repos() { jq -r '.repos[].name' "$MARKER"; }
dir_of() { echo "$FEATURE/$(jq -r --arg r "$1" '.repos[] | select(.name == $r) | .path' "$MARKER")"; }
base_of() { # the base branch as a ref: origin's when there is one
  local b d
  b="$(jq -r --arg r "$1" '.repos[] | select(.name == $r) | .base' "$MARKER")"
  d="$(dir_of "$1")"
  if git -C "$d" rev-parse -q --verify "refs/remotes/origin/$b" >/dev/null; then echo "origin/$b"; else echo "$b"; fi
}
HOME_DIR="$(dir_of "$HOME_NAME")"
WORK="docs/work/$ID"
PLAN="$HOME_DIR/$WORK/plan.md"

phase_text() { # the lines of one phase of the plan. No {1,3} in awk: the mawk of older Debian and Ubuntu can't read it
  awk -v want="$1" '/^#### Phase /{ n++ } /^##?#? /{ n = (/^### Phases/ ? 0 : -999) } n == want' "$PLAN"
}
phase_count() { awk '/^#### Phase /{ n++ } END { print n + 0 }' "$PLAN"; }

need_phase() { [[ "${1:-}" =~ ^[1-9][0-9]*$ ]] && [ "$1" -le "$(phase_count)" ] || die "which phase? The plan has $(phase_count)"; }

# The home repo is part of every phase, because the plan and the QA report change there.
phase_repos() {
  { echo "$HOME_NAME"; phase_text "$1" | sed -nE 's/^- \[.\] T[0-9]+ .*\| *repo: *([^ |]+).*/\1/p'; } | awk '!seen[$0]++'
}

has_branch() { git -C "$1" rev-parse -q --verify "refs/heads/$2" >/dev/null; }
own_phases() { # the phases that have a branch in this repo, lowest first
  git -C "$1" for-each-ref --format='%(refname:short)' refs/heads | sed -nE "s|^$PREFIX-([0-9]+)\$|\1|p" | sort -n
}
conf() { git -C "$1" config --get "branch.$2.tightloop-$3" || true; }
fork_of() { # repo-name dir branch: the commit the branch starts from
  local f
  f="$(conf "$2" "$3" fork)"
  echo "${f:-$(git -C "$2" merge-base "$(base_of "$1")" "$3")}"
}
set_conf() { git -C "$1" config "branch.$2.tightloop-$3" "$4"; }

adr_numbers() { # repo-dir ref: the numbers taken in docs/adr
  git -C "$1" ls-tree --name-only "$2" docs/adr/ 2>/dev/null | sed -nE 's|^docs/adr/([0-9]{4})-.*\.md$|\1|p'
}
next_adr() { # the number after the highest one on stdin
  local n
  n="$({ cat; echo 0000; } | sort -n | tail -1)"
  printf '%04d' $((10#$n + 1))
}
adr_phase() { sed -nE 's/^- Phase: *([0-9]+).*/\1/p' "$1" | head -1; }
