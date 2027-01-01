#!/usr/bin/env bash
# The branches of a feature: one per phase and repo, each on top of the one before. Run it inside the feature folder.
set -euo pipefail
# shellcheck source=lib.sh
. "$(dirname "$0")/lib.sh"

usage() {
  cat <<'E'
stack.sh status         every branch with its base, its pull request and what it needs
stack.sh start <phase>  check out the phase's branch in every repo it touches, made on top of the previous phase
stack.sh restack        rebase every open branch onto its base again: after a merge, a change below, or news on the base
stack.sh push           push every open branch, and point its pull request at the right base
stack.sh adr <phase>    give the phase's ADR drafts their numbers and move them to docs/adr
stack.sh merged <phase> [repo]  mark a phase as merged, in one repo or in all, where there is no GitHub to ask
E
}

on_github() { command -v gh >/dev/null && git -C "$1" remote get-url origin >/dev/null 2>&1; }

pr_of() { # dir branch → its latest pull request as JSON, or nothing. Fails when GitHub can't be asked
  local err jq
  on_github "$1" || return 0
  # not one from before the plan, of an earlier feature with the same slug; a day less, because ids have the local date
  jq="[.[] | select((.createdAt | fromdate) >= (\"${SINCE:-2000-01-01}T00:00:00Z\" | fromdate) - 86400)][0] // empty | tojson"
  { err="$(cd "$1" && gh pr list --head "$2" --state all --json number,state,baseRefName,headRefOid,createdAt,mergedAt,url --jq "$jq" 2>&1 >&3)"; } 3>&1 || case "$err" in
    *'known GitHub host'* | *'To get started with GitHub CLI'*) ;; # not on GitHub, or gh isn't used here
    *) die "could not ask GitHub about $2: $err" ;;
  esac
}

foreign() { # dir branch remote-tip: did somebody else push commits that the local branch doesn't have?
  [ -n "$3" ] && [ "$3" != "$(conf "$1" "$2" pushed)" ] && ! git -C "$1" merge-base --is-ancestor "$3" "$2"
}

warn_left_out() { # repo-name dir branch merged-commit: local commits that came after what was merged
  local at="$4" left
  git -C "$2" cat-file -e "$at^{commit}" 2>/dev/null || at="$(conf "$2" "$3" pushed)"
  [ -n "$at" ] || return 0
  left="$(git -C "$2" log --cherry-pick --right-only --no-merges --format='%h %s' "$at...$3" "^$(base_of "$1")" | paste -sd, -)"
  [ -z "$left" ] || note "$1: $3 was merged without these local commits: $left. Bring them in with the next open phase, or a pull request of their own"
}

is_merged() { # repo-name dir branch
  local pr base below at
  [ "$(conf "$2" "$3" merged)" = true ] && return 0
  pr="$(pr_of "$2" "$3")" || exit 1 # set -e is off in here
  if [ -n "$pr" ]; then
    [ "$(jq -r .state <<<"$pr")" = MERGED ] || return 1
    # merged into the branch of an earlier phase after that phase had landed: it never reached the base branch
    base="$(jq -r .baseRefName <<<"$pr")"
    if [[ "$base" =~ ^$PREFIX-[0-9]+$ ]]; then
      below="$(pr_of "$2" "$base")" || exit 1
      at="$(jq -r '.mergedAt // empty' <<<"${below:-null}")"
      if [ -n "$at" ] && [[ "$(jq -r .mergedAt <<<"$pr")" > "$at" ]]; then
        note "$1: $3 was merged into $base after $base had landed, so it is not on the base branch. It needs a new pull request"
        return 1
      fi
    fi
    warn_left_out "$1" "$2" "$3" "$(jq -r '.headRefOid // empty' <<<"$pr")"
  else
    # without a pull request: merged when its own commits are on the base branch
    [ "$(git -C "$2" rev-parse "$3")" != "$(conf "$2" "$3" fork)" ] || return 1
    git -C "$2" merge-base --is-ancestor "$3" "$(base_of "$1")" || return 1
  fi
  set_conf "$2" "$3" merged true
}

below() { # repo-name dir phase → what the phase's branch stands on: the nearest open phase below, or the base branch
  local n
  for n in $(own_phases "$2" | sort -rn); do
    [ "$n" -lt "$3" ] || continue
    is_merged "$1" "$2" "$PREFIX-$n" || { echo "$PREFIX-$n"; return; }
  done
  base_of "$1"
}

back_file() { echo "$(git -C "$1" rev-parse --absolute-git-dir)/tightloop-back"; } # the branch to return to after a restack

rebasing() { [ -d "$(git -C "$1" rev-parse --absolute-git-dir)/rebase-merge" ]; }

need_clean() {
  local r d
  for r in $(repos); do
    d="$(dir_of "$r")"
    if rebasing "$d"; then die "$r: a rebase is waiting in $d. Resolve the conflict, 'git add' the files, 'git rebase --continue', then run this again"; fi
    [ -z "$(git -C "$d" status --porcelain)" ] || die "$r: commit or remove the uncommitted changes in $d first"
  done
}

start() {
  local phase="${1:-}" r d b on
  need_phase "$phase"
  need_clean
  for r in $(phase_repos "$phase"); do
    d="$(dir_of "$r")"
    [ -d "$d" ] || die "the plan names repo '$r', which is not in this feature folder"
    b="$PREFIX-$phase"
    rm -f "$(back_file "$d")"
    if has_branch "$d" "$b"; then
      git -C "$d" checkout -q "$b"
    else
      on="$(below "$r" "$d" "$phase")"
      git -C "$d" checkout -q --no-track -b "$b" "$on"
      set_conf "$d" "$b" parent "$on"
      set_conf "$d" "$b" fork "$(git -C "$d" rev-parse "$on")"
    fi
    echo "$r: $b on $(conf "$d" "$b" parent)"
  done
}

# Two entries at the top of a changelog always conflict, and always resolve the same way: keep both, the branch's first.
# When the branch only added an entry, that one goes on top of what is below. Otherwise it is a union of the lines.
merge_changelog() { # dir file
  local t
  t="$(mktemp -d)"
  git -C "$1" show ":1:$2" >"$t/base" 2>/dev/null || : >"$t/base"
  git -C "$1" show ":2:$2" >"$t/below"
  git -C "$1" show ":3:$2" >"$t/own"
  perl -e '
    my ($base, $own, $below) = map { open my $in, "<", $_ or die; [<$in>] } @ARGV;
    my ($s, $p) = (0, 0);
    $s++ while $s < @$base && $s < @$own && $base->[-1 - $s] eq $own->[-1 - $s];
    my ($at, $n) = (@$base - $s, @$own - @$base); # own has n more lines, at this position
    $p++ while $p < $at && $base->[$p] eq $own->[$p];
    exit 1 if $n < 1 || $p < $at;
    $at++ while $at < @$base && $own->[$at] !~ /^## / && $base->[$at] eq $own->[$at];
    exit 1 if $own->[$at] !~ /^## / || grep { /^## / } @$base[0 .. $at - 1];
    my ($top) = grep { $below->[$_] =~ /^## / } 0 .. $#$below;
    exit 1 if !defined $top;
    print @$below[0 .. $top - 1], @$own[$at .. $at + $n - 1], @$below[$top .. $#$below];
  ' "$t/base" "$t/own" "$t/below" >"$t/merged" ||
    # a union can swallow the blank line between two entries
    git merge-file -p --union "$t/own" "$t/base" "$t/below" | awk '/^## / && NR > 1 && last != "" { print "" } { print; last = $0 }' >"$t/merged"
  cat "$t/merged" >"$1/$2"
  rm -r "$t"
  git -C "$1" add -- "$2"
}

finish_rebase() { # repo-name dir branch
  local files f
  while rebasing "$2"; do
    files="$(git -C "$2" diff --no-renames --name-only --diff-filter=U)"
    for f in $files; do
      [ "$(basename "$f")" = CHANGELOG.md ] && git -C "$2" cat-file -e ":3:$f" 2>/dev/null && git -C "$2" cat-file -e ":2:$f" 2>/dev/null ||
        die "$1: $3 conflicts in $(echo "$files" | tr '\n' ' '). Resolve it in $2, 'git add' the files, 'git rebase --continue', then run this again"
    done
    [ -n "$files" ] || die "$1: the rebase of $3 stopped without a conflict; look at 'git status' in $2"
    for f in $files; do merge_changelog "$2" "$f"; done
    GIT_EDITOR=true git -C "$2" rebase --continue >/dev/null 2>&1 || true
  done
}

edit_added() { # dir below old new slug: change an ADR's number, but only on lines this branch added
  local f
  git -C "$1" diff --no-renames --name-only --diff-filter=AM "$2" | while IFS= read -r f; do
    (cd "$1" && git diff --no-renames -U0 "$2" -- "$f" | OLD="$3" NEW="$4" SLUG="$5" FILE="$f" perl -e '
      my %own;
      while (<STDIN>) { if (/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/) { $own{$_} = 1 for $1 .. $1 + ($2 // 1) - 1 } }
      my ($o, $n, $s, $f) = @ENV{qw(OLD NEW SLUG FILE)};
      open my $in, "<", $f or exit; my @l = <$in>; close $in;
      my $changed = 0;
      for my $i (0 .. $#l) {
        next unless $own{$i + 1};
        my $was = $l[$i];
        $l[$i] =~ s/\b$o-\Q$s\E\b/$n-$s/g;
        $l[$i] =~ s/^# $o:/# $n:/ if $f =~ m{docs/adr/$n-};
        $l[$i] =~ s/(\bADRs?\b|^- Status:)([^.;\n]*)/my ($a, $b) = ($1, $2); $b =~ s{\b$o\b}{$n}g; "$a$b"/ge;
        $changed ||= $l[$i] ne $was;
      }
      if ($changed) { open my $out, ">", $f or die; print $out @l; }')
  done
}

# When a branch gets new numbers, that is one commit of its own ("renumber" in its config, with the changes in "renames").
# The branches above still say the old numbers, often on the same lines, so they cross that commit in a separate step.
renumber_adrs() { # repo-name dir branch below inherited-renames
  local taken own f num slug new old did=""
  taken="$(adr_numbers "$2" "$4")"
  own="$(git -C "$2" diff --no-renames --name-only --diff-filter=A "$4" "$3" -- docs/adr | sed -nE 's|^docs/adr/([0-9]{4}-.*)\.md$|\1|p')"
  local mine=""
  for f in $own; do
    num="${f%%-*}" slug="${f#*-}"
    echo "$taken" | grep -qx "$num" || continue
    new="$({ echo "$taken"; adr_numbers "$2" "$3"; echo "$mine" | awk 'NF { print $2 }'; } | next_adr)"
    git -C "$2" mv "docs/adr/$f.md" "docs/adr/$new-$slug.md"
    mine="$mine$num $new $slug"$'\n'
  done
  while read -r old new slug; do
    [ -n "$old" ] || continue
    edit_added "$2" "$4" "$old" "$new" "$slug"
    did="$did, $old to $new"
  done <<<"$mine$5"
  if [ -n "$(git -C "$2" status --porcelain)" ]; then
    git -C "$2" add -A
    git -C "$2" commit -q -m "docs: renumber ADR ${did#, }"
    set_conf "$2" "$3" renumber "$(git -C "$2" rev-parse HEAD)"
    set_conf "$2" "$3" renames "$mine$5"
    echo "$1: $3 renumbered ADR ${did#, }. Look for the old number in other repos and pull request texts"
  fi
}

move_onto() { # repo-name dir branch target [git rebase options]
  local r="$1" d="$2" b="$3" to="$4"
  shift 4
  [ "$(conf "$d" "$b" fork)" != "$to" ] || return 0
  set_conf "$d" "$b" pending "$to"
  git -C "$d" rebase -q "$@" --onto "$to" "$(conf "$d" "$b" fork)" "$b" >/dev/null 2>&1 || finish_rebase "$r" "$d" "$b"
  git -C "$d" merge-base --is-ancestor "$to" "$b" || die "$r: could not rebase $b; look at $d"
  git -C "$d" config --unset "branch.$b.tightloop-pending"
  set_conf "$d" "$b" fork "$to"
}

restack() {
  local r d n b on tip fork pending back remote renumber renames
  need_clean
  for r in $(repos); do
    d="$(dir_of "$r")"
    if git -C "$d" remote get-url origin >/dev/null 2>&1; then git -C "$d" fetch -q --prune origin || die "$r: could not fetch"; fi
    # kept in a file, because a conflict can stop this on another branch
    back="$(back_file "$d")"
    [ -f "$back" ] || git -C "$d" branch --show-current >"$back"
    for n in $(own_phases "$d"); do
      b="$PREFIX-$n"
      if is_merged "$r" "$d" "$b"; then echo "$r: $b is merged"; continue; fi
      git -C "$d" checkout -q "$b"

      # commits that somebody else pushed to this branch
      remote="$(git -C "$d" rev-parse -q --verify "refs/remotes/origin/$b" || true)"
      if foreign "$d" "$b" "$remote"; then
        git -C "$d" merge -q --ff-only "$remote" 2>/dev/null ||
          die "$r: origin/$b has commits that are not in the local branch. Bring them in (git cherry-pick), then: git -C $d config branch.$b.tightloop-pushed $remote"
        echo "$r: $b took over commits from origin"
      fi
      [ -z "$remote" ] || set_conf "$d" "$b" pushed "$remote" # all of it is in the local branch, also after a rebase

      # a rebase that stopped at a conflict and was finished by hand
      pending="$(conf "$d" "$b" pending)"
      if [ -n "$pending" ]; then
        if git -C "$d" merge-base --is-ancestor "$pending" "$b"; then set_conf "$d" "$b" fork "$pending"; fi
        git -C "$d" config --unset "branch.$b.tightloop-pending"
      fi

      on="$(below "$r" "$d" "$n")"
      tip="$(git -C "$d" rev-parse "$on")"
      fork="$(conf "$d" "$b" fork)"
      [ -n "$fork" ] || fork="$(git -C "$d" merge-base "$on" "$b")"
      set_conf "$d" "$b" parent "$on"
      set_conf "$d" "$b" fork "$fork"
      renames=""
      if [ "$fork" != "$tip" ]; then
        renumber="$(conf "$d" "$on" renumber)"
        if [ -n "$renumber" ] && git -C "$d" merge-base --is-ancestor "$renumber" "$tip" && ! git -C "$d" merge-base --is-ancestor "$renumber" "$fork"; then
          move_onto "$r" "$d" "$b" "$(git -C "$d" rev-parse "$renumber^")"
          move_onto "$r" "$d" "$b" "$renumber" -X theirs # only numbers can conflict here; the next step corrects them
          renames="$(conf "$d" "$on" renames)"
        fi
        move_onto "$r" "$d" "$b" "$tip"
        echo "$r: $b is now on $on"
      else
        echo "$r: $b is up to date with $on"
      fi
      renumber_adrs "$r" "$d" "$b" "$on" "$renames"
    done
    [ ! -s "$back" ] || git -C "$d" checkout -q "$(cat "$back")"
    rm "$back"
  done
}

push() {
  local r d n b on pr want remote
  need_clean
  for r in $(repos); do
    d="$(dir_of "$r")"
    for n in $(own_phases "$d"); do
      b="$PREFIX-$n"
      if is_merged "$r" "$d" "$b"; then continue; fi
      on="$(below "$r" "$d" "$n")"
      [ "$(git -C "$d" rev-parse "$b")" != "$(git -C "$d" rev-parse "$on")" ] || continue # nothing in it yet
      # news on the base branch can wait, as in any pull request; a phase below has to be in it whole
      want="$on"
      [ "$on" != "$(base_of "$r")" ] || want="$(fork_of "$r" "$d" "$b")"
      { git -C "$d" merge-base --is-ancestor "$want" "$b" && git -C "$d" merge-base --is-ancestor "$want" "$on"; } || die "$r: $b is not on top of $on; run restack first"
      remote="$(git -C "$d" rev-parse -q --verify "refs/remotes/origin/$b" || true)"
      if [ "$remote" != "$(git -C "$d" rev-parse "$b")" ]; then
        # any fetch in the user's checkout moves origin/$b too, so the lease alone would let their commits be overwritten
        if foreign "$d" "$b" "$remote"; then die "$r: origin/$b has commits that are not in the local branch; run restack first"; fi
        # and what was pushed after the last fetch is refused by the lease
        git -C "$d" push -q --force-with-lease="refs/heads/$b:$remote" origin "refs/heads/$b:refs/heads/$b" || die "$r: $b was not pushed"
        echo "$r: pushed $b"
      fi
      set_conf "$d" "$b" pushed "$(git -C "$d" rev-parse "$b")"
      pr="$(pr_of "$d" "$b")"
      want="${on#origin/}"
      if [ -n "$pr" ] && [ "$(jq -r .state <<<"$pr")" = OPEN ] && [ "$(jq -r .baseRefName <<<"$pr")" != "$want" ]; then
        (cd "$d" && gh pr edit "$(jq -r .number <<<"$pr")" --base "$want" >/dev/null) || die "$r: could not point the pull request of $b at $want"
        echo "$r: the pull request of $b now targets $want"
      fi
    done
  done
}

status() {
  local r d n b on pr todo f
  for r in $(repos); do
    d="$(dir_of "$r")"
    for n in $(own_phases "$d"); do
      b="$PREFIX-$n"
      if is_merged "$r" "$d" "$b"; then echo "$r: $b merged"; continue; fi
      on="$(below "$r" "$d" "$n")"
      todo=""
      [ "$(git -C "$d" rev-parse "$on")" = "$(conf "$d" "$b" fork)" ] || todo="$todo, needs restack"
      [ "$(git -C "$d" rev-parse -q --verify "refs/remotes/origin/$b" || true)" = "$(git -C "$d" rev-parse "$b")" ] || todo="$todo, not pushed"
      pr="$(pr_of "$d" "$b")"
      echo "$r: $b, base ${on#origin/}, $([ -n "$pr" ] && jq -r '"PR #\(.number) \(.state | ascii_downcase) \(.url // "")"' <<<"$pr" || echo 'no PR')$todo"
    done
    [ "$(phase_count)" -gt 1 ] || continue
    for f in "$d"/.github/workflows/*.y*ml; do
      [ -f "$f" ] || continue
      if awk '/^ +pull_request(_target)?:/{ on = 1; match($0, /^ +/); w = RLENGTH; next } on && /[^ ]/{ match($0, /^ */); if (RLENGTH <= w) on = 0; else if (/^ +branches:/) found = 1 } END { exit !found }' "$f"; then
        echo "$r: warning, $(basename "$f") runs only for pull requests to certain branches, so maybe not for stacked ones"
      fi
    done
    if on_github "$d" && [ "$(cd "$d" && gh repo view --json deleteBranchOnMerge --jq .deleteBranchOnMerge 2>/dev/null)" = false ]; then
      echo "$r: warning, GitHub keeps merged branches here. After merging a phase, run the build again before merging the next one, or it lands in the old branch"
    fi
  done
}

adr() {
  local phase="${1:-}" f slug r d n
  need_phase "$phase"
  for f in "$HOME_DIR/$WORK"/adr/*.md; do
    [ -f "$f" ] || continue
    n="$(adr_phase "$f")"
    [ "${n:-1}" -le "$phase" ] || continue
    slug="$(basename "$f" .md)"
    r="$(sed -nE 's/^- Repo: *([^ ]+).*/\1/p' "$f" | head -1)"
    r="${r:-$HOME_NAME}"
    d="$(dir_of "$r")"
    [ "$d" != "$FEATURE/" ] && [ -d "$d" ] || die "$f: no repo '$r' in this feature"
    if [ ! -d "$d/docs/adr" ]; then
      mkdir -p "$d/docs/adr"
      cp "$(dirname "$0")/../assets/adr-readme.md" "$d/docs/adr/README.md"
    fi
    n="$({ adr_numbers "$d" "$(base_of "$r")"; find "$d/docs/adr" -name '[0-9][0-9][0-9][0-9]-*.md' -exec basename {} \; | cut -c1-4; } | next_adr)"
    awk -v n="$n" '!title && sub(/^# /, "# " n ": ") { title = 1 } !/^- (Phase|Repo): / { print }' "$f" >"$d/docs/adr/$n-$slug.md"
    rm "$f"
    N="$n" S="$slug" perl -pi -e 's/(?<![\w-])\Q$ENV{S}\E \(new\)/$ENV{N}-$ENV{S} (new)/ if /^ADRs:/' "$PLAN"
    echo "$r: docs/adr/$n-$slug.md"
  done
}

merged() {
  local r d b
  need_phase "${1:-}"
  b="$PREFIX-$1"
  [ -z "${2:-}" ] || repos | grep -qxF -- "$2" || die "no repo '$2' in this feature"
  for r in ${2:-$(repos)}; do
    d="$(dir_of "$r")"
    has_branch "$d" "$b" || continue
    warn_left_out "$r" "$d" "$b" "$(conf "$d" "$b" pushed)"
    set_conf "$d" "$b" merged true
  done
}

cmd="${1:-}"
[ $# -gt 0 ] && shift
case "$cmd" in
  status | start | restack | push | adr | merged) "$cmd" "$@" ;;
  *) usage; [ -z "$cmd" ] || exit 1 ;;
esac
