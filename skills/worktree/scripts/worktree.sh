#!/usr/bin/env bash
# One isolated folder per feature: a git worktree of every repo it touches, its own ports and its own databases.
# Needs git and jq. Works with Bash 3.2.
set -euo pipefail

MARKER=.tightloop.json
STATE="${TIGHTLOOP_STATE:-${XDG_STATE_HOME:-$HOME/.local/state}/tightloop}/slots"
MAX_SLOTS=60

usage() {
  cat <<'E'
worktree.sh create <id>              isolated folder for an approved plan; run it again to continue after an error
worktree.sh env [repo path]          names and hosts in a repo's local config files, no other values
worktree.sh list                     every feature with its status, branches, port offset and folder
worktree.sh remove <id> [--force]    drop databases, worktrees and pushed branches, then update the checkouts
worktree.sh approve [message]        inside a feature folder: commit a plan the user changed and approved again
E
}
die() { echo "worktree: $*" >&2; exit 1; }
note() { echo "worktree: $*" >&2; }

command -v jq >/dev/null || die "jq is missing; install it first"

front() { awk -v k="$2:" '/^---$/ { if (++n == 2) exit; next } n == 1 && $1 == k { print $2; exit }' "$1"; }
slug_of() { echo "$1" | sed -E 's/^[0-9]{4}-[0-9]{2}-[0-9]{2}-//'; }
lower() { printf '%s\n' "$1" | tr '[:upper:]' '[:lower:]'; }
real() { (cd "$1" 2>/dev/null && pwd -P); }

# "<repo> <first phase that has a task in it>", one line per repo of the plan
plan_repos() {
  awk '/^#### Phase /{ p++ }
    /^- \[.\] T[0-9]+ / && match($0, /\| *repo: *[^ |]+/) {
      r = substr($0, RSTART, RLENGTH); sub(/.*: */, "", r); if (!(r in seen)) { seen[r] = 1; print r, (p ? p : 1) } }' "$1"
}

find_feature() { # id or slug → its folder
  local f want
  want="$(slug_of "$1")"
  for f in "$STATE"/*/feature; do
    [ -f "$f" ] || continue
    [ "$(slug_of "$(cat "${f%/feature}/id")")" = "$want" ] || continue
    case "$1" in [0-9][0-9][0-9][0-9]-*) [ "$(cat "${f%/feature}/id")" = "$1" ] || continue ;; esac
    cat "$f"
  done
}

take_slot() { # id folder → slot number; mkdir is atomic, so two features created at once get different ones
  local n
  mkdir -p "$STATE"
  for ((n = 1; n <= MAX_SLOTS; n++)); do
    if mkdir "$STATE/$n" 2>/dev/null; then
      echo "$1" >"$STATE/$n/id"
      echo "$2" >"$STATE/$n/feature"
      echo "$n"
      return
    fi
  done
  die "all $MAX_SLOTS slots are taken; remove a feature first"
}

run_env() { # up|down folder repo-name; prints what the script prints
  local m="$2/$MARKER" path src env slot
  path="$2/$(jq -r --arg r "$3" '.repos[] | select(.name == $r) | .path' "$m")"
  src="$(jq -r --arg r "$3" '.repos[] | select(.name == $r) | .source' "$m")"
  env="$(jq -r --arg r "$3" '.repos[] | select(.name == $r) | .env' "$m")"
  slot="$(jq -r .slot "$m")"
  [ -f "$path/$env" ] || return 0
  (cd "$path" && TIGHTLOOP_ID="$(jq -r .id "$m")" TIGHTLOOP_SLOT="$slot" TIGHTLOOP_PORT_OFFSET="$((slot * 100))" \
    TIGHTLOOP_DB_PREFIX="tl${slot}_" TIGHTLOOP_FEATURE="$2" TIGHTLOOP_SOURCE="$src" bash "$env" "$1")
}

local_files() { # repo: its ignored config files (.env, Java, .NET), wherever they are
  local f names='\.env|\.env\.[^/]*|\.envrc|[^/]*\.properties|application[^/]*\.ya?ml|appsettings[^/]*\.json'
  (cd "$1" && git -c core.quotePath=false ls-files --others --ignored --exclude-standard --directory) | { grep -iE "(^|/)($names)\$" || true; } |
    while IFS= read -r f; do [ ! -f "$1/$f" ] || printf '%s\n' "$f"; done
}

is_live() { # repo file: it, or anything it links to, is named after production or staging; "products" is no production
  local at="$1/$2" seen="$2" to hops=0
  while [ -L "$at" ]; do
    [ $((hops += 1)) -le 20 ] || return 0
    to="$(readlink "$at")" || return 0
    case "$to" in /*) at="$to" ;; *) at="$(dirname "$at")/$to" ;; esac
    seen="$seen $to $(real "$(dirname "$at")")" || return 0 # its folder can be a link too
  done
  [[ "$(lower "$seen" | sed -E 's/product([^i]|$)/\1/g')" =~ prod|stag ]]
}

copy_local_files() { # source target: the local files, never those of production or staging
  local f
  local_files "$1" | while IFS= read -r f; do
    [ -e "$2/$f" ] && continue
    if is_live "$1" "$f"; then note "not copied: $f"; continue; fi
    # ignored in the user's checkout, but maybe not on this branch: then it could be committed
    git -C "$2" check-ignore -q -- "$f" || { note "not copied, git doesn't ignore it on this branch: $f"; continue; }
    mkdir -p "$2/$(dirname "$f")"
    cp -p "$1/$f" "$2/$f"
    note "copied $f"
  done
}

show_env() { # [repo path]: what an agent may know about the local config files; a value is shown only if it is a plain host
  local repo f props any=""
  repo="$(git -C "${1:-.}" rev-parse --show-toplevel 2>/dev/null)" || die "no git repo at ${1:-.}"
  while IFS= read -r f; do
    any=1
    if is_live "$repo" "$f"; then echo "$f: not copied, named after production or staging"; continue; fi
    echo "$f: copied by create, if git ignores it on the base branch too"
    case "$(lower "$f")" in
      *.yml | *.yaml | *.json) echo "  (names and hosts are not shown for this format)"; continue ;;
      *.properties) props=1 ;;
      *) props="" ;;
    esac
    # bytes, not characters: .properties files are often Latin-1, on which the awk of macOS stops
    LC_ALL=C awk -v props="$props" '
      function goes_on(line) { return match(line, /\\+$/) && RLENGTH % 2 } # an even number is escaped backslashes
      function plain(h) { return h ~ /^[A-Za-z0-9._-]+(:[0-9]+)?(,[A-Za-z0-9._-]+(:[0-9]+)?)*$/ || h ~ /^\[[0-9A-Fa-f:]+\](:[0-9]+)?$/ }
      # shell code can hold secrets in any form, so nothing is guessed after it
      function halt() { print "  (line " NR " is not plain KEY=value; nothing after it is shown)"; open = ""; exit }
      function describe(name, v,   rest, at) {
        if (v == "") return " (empty)"
        if (match(v, /^[A-Za-z][A-Za-z0-9+.:-]*:\/\//)) {
          v = substr(v, RLENGTH + 1)
          if (at = match(v, /[\/?#;]/)) { rest = substr(v, at); v = substr(v, 1, at - 1) }
          sub(/^.*@/, "", v)
          # an @ further on: the cut may be inside a password
          return (rest !~ /@/ && plain(v)) ? " -> " v : " (a URL, its host is unclear)"
        }
        if (v ~ /:\/\//) return " (holds a URL, its host is unclear)"
        return (toupper(name) ~ /(^|[_.-])HOST(NAME)?$/ && plain(v)) ? " -> " v : ""
      }
      NR == 1 { sub(/^\357\273\277/, "") } # a byte order mark
      { sub(/\r$/, "") }
      # the lines of a multi-line value can look like names
      more { more = goes_on($0); next }
      open != "" { if (open == "\"") gsub(/\\./, ""); if (at = index($0, open)) { if (length(open) == 1 && substr($0, at + 1) !~ /^[ \t]*(#.*)?$/) halt(); open = "" }; next }
      /^[ \t]*#/ || props && /^[ \t]*!/ { next }
      { more = goes_on($0) } # also for a line whose name is not understood below
      !(props ? match($0, /^[ \t]*[A-Za-z0-9_.%"\[\]-]+[ \t]*[=:]/) : match($0, /^[ \t]*(export[ \t]+)?[A-Za-z_][A-Za-z0-9_.-]*([ \t]*=|:[ \t])/)) { if (!props && /[^ \t]/) halt(); next }
      {
        name = substr($0, 1, RLENGTH - 1); v = substr($0, RLENGTH + 1)
        gsub(/^[ \t]+|:?[ \t]*$/, "", name); sub(/^export[ \t]+/, "", name); gsub(/^[ \t]+|[ \t]+$/, "", v)
        c = substr(v, 1, 1); odd = 0
        if (!props && (c == "\"" || c == "\047" || c == "`")) {
          v = substr(v, 2); if (c == "\"") gsub(/\\./, "", v)
          if (at = index(v, c)) { odd = substr(v, at + 1) !~ /^[ \t]*(#.*)?$/; v = substr(v, 1, at - 1) } else { open = c; more = 0 }
        } else {
          if (!props) { sub(/(^|[ \t]+)#.*$/, "", v); rest = v; gsub(/\$\([^()]*\)/, "", rest); odd = rest ~ /["\047`]|\$\(|<</ }
          if (!more && v ~ /^-----BEGIN/ && v !~ /-----END/) open = "-----END"
        }
        # a value that goes on in the next line: its host may be cut in two
        coded = props && v ~ /\\u00/ # may be the @ after a password
        if (props) gsub(/\\/, "", v)
        if (open != "") last = name
        print "  " name (more ? " (several lines, not read)" : coded ? " (escaped characters, not read)" : open != "" || odd ? "" : describe(name, v))
        if (odd) halt()
      }
      END { if (open != "") print "  (the value of " last " never ends; names after it are not shown)" }' "$repo/$f"
  done < <(local_files "$repo")
  [ -n "$any" ] || echo "No local config files."
}

create() {
  local id="${1:-}" home plan slug prefix folder parent root name marker slot config
  [ -n "$id" ] || die "which plan? worktree.sh create <id>"
  folder="$(find_feature "$id" | head -1)"
  if [ -z "$folder" ]; then
    home="$(git rev-parse --show-toplevel 2>/dev/null)" || die "run this in the home repo, the one with docs/work/$id"
    home="$(real "$home")"
    plan="$home/docs/work/$id/plan.md"
    [ -f "$plan" ] || die "no plan at docs/work/$id/plan.md in $home"
    [ "$(front "$plan" status)" = approved ] || die "the plan's status is '$(front "$plan" status)', not approved"
    slug="$(slug_of "$id")"
    [[ "$slug" =~ ^[a-z0-9][a-z0-9-]*$ ]] || die "'$slug' is no usable slug: lower case letters, digits and dashes"
    prefix=feat/$slug
    [ "$(front "$plan" type)" = bug ] && prefix=fix/$slug

    # every repo as name, checkout, base, env script; without tightloop.json there is only this one
    config="$home/tightloop.json"
    local all="" r_name r_path r_base r_env home_name=""
    if [ -f "$config" ]; then
      while IFS=$'\t' read -r r_name r_path r_base r_env; do
        r_path="$(real "$home/$r_path")" || die "tightloop.json: repo '$r_name' is not at that path"
        [ "$r_path" = "$home" ] && home_name="$r_name"
        case "$r_base" in -*) false ;; *) git check-ref-format --branch "$r_base" >/dev/null 2>&1 ;; esac || die "tightloop.json: '$r_base' is no branch name"
        all="$all$r_name"$'\t'"$r_path"$'\t'"$r_base"$'\t'"$r_env"$'\n'
      done < <(jq -r '.repos[] | [.name, .path, (.base // "main"), (.env // "scripts/worktree-env.sh")] | @tsv' "$config")
    fi
    if [ -z "$home_name" ]; then
      home_name="$(basename "$home")"
      r_base="$(git -C "$home" symbolic-ref -q --short refs/remotes/origin/HEAD 2>/dev/null | sed 's|^origin/||')" || true
      [ -n "$r_base" ] || r_base="$(git -C "$home" branch --format='%(refname:short)' | grep -xE 'main|master' | head -1)" || true
      [ -n "$r_base" ] || die "cannot tell the base branch of $home"
      all="$home_name"$'\t'"$home"$'\t'"$r_base"$'\t'"scripts/worktree-env.sh"$'\n'"$all"
    fi
    for name in $(plan_repos "$plan" | awk '{ print $1 }'); do
      printf '%s' "$all" | cut -f1 | grep -qxF -- "$name" || die "the plan names repo '$name', which is not in tightloop.json"
    done

    # the same relative layout as the checkouts: paths from their deepest common parent
    parent="$(dirname "$home")"
    while IFS=$'\t' read -r r_name r_path r_base r_env; do
      while [ "$parent" != / ] && [ "${r_path#"$parent"/}" = "$r_path" ]; do parent="$(dirname "$parent")"; done
    done < <(printf '%s' "$all")
    root="${TIGHTLOOP_FEATURES:-$(dirname "$home")/$(basename "$home")-features}"
    mkdir -p "$root"
    folder="$(real "$root")/$slug"
    [ ! -e "$folder" ] || die "$folder already exists and is not a feature of this id"
    slot="$(take_slot "$id" "$folder")"
    mkdir "$folder"
    # the plan and tightloop.json live in the home repo, so it takes part in every feature, from phase 1
    { printf '%s' "$all" | while IFS=$'\t' read -r r_name r_path r_base r_env; do
        name="$(plan_repos "$plan" | awk -v r="$r_name" '$1 == r { print $2 }')"
        [ "$r_name" = "$home_name" ] && name=1
        [ -n "$name" ] || continue
        jq -n --arg n "$r_name" --arg p "${r_path#"${parent%/}"/}" --arg s "$r_path" --arg b "$r_base" --arg e "$r_env" --argjson f "$name" \
          '{name: $n, path: $p, source: $s, base: $b, env: $e, firstPhase: $f}'
      done; } | jq -s --arg id "$id" --arg b "$prefix" --arg h "$home_name" --argjson s "$slot" \
      '{id: $id, branch: $b, slot: $s, portOffset: ($s * 100), home: $h, repos: .}' >"$folder/$MARKER"
  fi
  [ -d "$folder" ] || die "$folder is gone; run: worktree.sh remove $id --force"
  marker="$folder/$MARKER"
  id="$(jq -r .id "$marker")"
  slug="$(slug_of "$id")"
  prefix="$(jq -r .branch "$marker")"
  home_name="$(jq -r .home "$marker")"

  local r src base env first path branch start home_path="" home_src=""
  while IFS=$'\t' read -r r path src base env first; do
    path="$folder/$path"
    branch="$prefix-$first"
    if [ ! -e "$path/.git" ]; then
      if git -C "$src" remote get-url origin >/dev/null 2>&1; then
        git -C "$src" fetch -q origin "refs/heads/$base" || note "could not fetch $r; using what is there"
      fi
      start="$base"
      git -C "$src" rev-parse -q --verify "refs/remotes/origin/$base" >/dev/null && start="origin/$base"
      mkdir -p "$(dirname "$path")"
      if git -C "$src" rev-parse -q --verify "refs/heads/$branch" >/dev/null; then
        git -C "$src" worktree add -q "$path" "$branch" || die "$r: could not add the worktree"
      else
        git -C "$src" worktree add -q --no-track -b "$branch" "$path" "$start" || die "$r: could not add the worktree"
        git -C "$src" config "branch.$branch.tightloop-parent" "$start"
        git -C "$src" config "branch.$branch.tightloop-fork" "$(git -C "$src" rev-parse "$start")"
      fi
    fi
    copy_local_files "$src" "$path"
    if [ ! -f "$path/$env" ] && [ -f "$src/$env" ]; then # written and reviewed on first use, not merged yet
      mkdir -p "$(dirname "$path/$env")"
      cp -p "$src/$env" "$path/$env"
      git -C "$path" add -- "$env"
      git -C "$path" commit -q -m "chore: add the worktree environment script" -- "$env"
    fi
    if [ "$r" = "$home_name" ]; then home_path="$path"; home_src="$src"; fi
  done < <(jq -r '.repos[] | [.name, .path, .source, .base, .env, .firstPhase] | @tsv' "$marker")

  # the approved plan is the feature's first commit in the home repo
  if [ -z "$(git -C "$home_path" rev-parse -q --verify "refs/tightloop/$slug" || true)" ]; then
    if [ -d "$home_src/docs/work/$id" ] && [ ! -e "$home_path/docs/work/$id" ]; then
      mkdir -p "$home_path/docs/work"
      mv "$home_src/docs/work/$id" "$home_path/docs/work/$id"
    fi
    if [ -f "$home_src/tightloop.json" ] && [ ! -f "$home_path/tightloop.json" ]; then
      cp "$home_src/tightloop.json" "$home_path/tightloop.json"
    fi
    commit_plan "$folder" "docs: plan $slug"
  fi

  local services="" out
  while IFS= read -r r; do
    out="$(run_env up "$folder" "$r")" || die "$r: the environment script failed; fix it and run this again, or remove the feature"
    [ -n "$out" ] && services="$services$(printf '%s\n' "$out" | sed "s|^|- $r: |")"$'\n'
  done < <(jq -r '.repos[].name' "$marker")
  write_guide "$folder" "$services"
  echo "$folder"
}

commit_plan() { # folder message: commit the plan, and remember that commit as the approved one
  local m="$1/$MARKER" id home slug
  id="$(jq -r .id "$m")"
  slug="$(slug_of "$id")"
  home="$1/$(jq -r '.home as $h | .repos[] | select(.name == $h) | .path' "$m")"
  git -C "$home" add -- "docs/work/$id"
  [ -f "$home/tightloop.json" ] && git -C "$home" add -- tightloop.json
  git -C "$home" diff --cached --quiet || git -C "$home" commit -q -m "$2"
  # a ref, so the commit survives rebases and squash merges
  git -C "$home" update-ref "refs/tightloop/$slug" HEAD
}

write_guide() { # folder services: what an agent that starts here must know
  local m="$1/$MARKER" id
  id="$(jq -r .id "$m")"
  {
    echo "# Feature: $id"
    echo
    echo "An isolated folder for one feature, made by tightloop. Work only inside it. The plan is"
    echo "\`$(jq -r '.home as $h | .repos[] | select(.name == $h) | .path' "$m")/docs/work/$id/plan.md\`."
    echo
    echo "## Repos"
    echo
    echo "Each is a git worktree with its own history. Read its \`AGENTS.md\` or \`CLAUDE.md\` before you change it."
    echo
    jq -r '.repos[] | "- `\(.name)`: `\(.path)`, based on `\(.base)`"' "$m"
    echo
    echo "Branches: \`$(jq -r .branch "$m")-<phase>\`, the same in every repo."
    echo
    echo "## Environment"
    echo
    echo "Ports are the project's usual ones + $(jq -r .portOffset "$m"). Databases start with \`tl$(jq -r .slot "$m")_\`. Use no others:"
    echo "they belong to the user or to another feature."
    echo
    if [ -n "$2" ]; then printf '%s' "$2"; else echo "No repo here has an environment script, so nothing was set up."; fi
  } >"$1/AGENTS.md"
  echo '@AGENTS.md' >"$1/CLAUDE.md"
}

list() {
  local d f m id home status branches any=""
  for d in $(ls "$STATE" 2>/dev/null | sort -n); do
    f="$(cat "$STATE/$d/feature" 2>/dev/null)" || continue
    [ -n "$any" ] || printf '%-34s %-9s %-34s %-7s %s\n' FEATURE STATUS BRANCHES PORTS FOLDER
    any=1
    m="$f/$MARKER"
    id="$(cat "$STATE/$d/id")"
    if [ ! -f "$m" ]; then
      printf '%-34s %-9s %-34s %-7s %s\n' "$id" missing - "+$((d * 100))" "$f"
      continue
    fi
    home="$f/$(jq -r '.home as $h | .repos[] | select(.name == $h) | .path' "$m")"
    status="$(front "$home/docs/work/$id/plan.md" status 2>/dev/null)" || status="?"
    branches="$(jq -r '.repos[] | [.name, .path] | @tsv' "$m" | while IFS=$'\t' read -r r p; do
      echo "$r:$(git -C "$f/$p" branch --show-current 2>/dev/null | sed "s|.*-||")"; done | paste -sd' ' -)"
    printf '%-34s %-9s %-34s %-7s %s\n' "$id" "${status:-?}" "$(jq -r .branch "$m") ($branches)" "+$((d * 100))" "$f"
  done
  [ -n "$any" ] || echo "No features."
}

own_branches() { # repo prefix: <prefix>-<number> only, so feature "x" never touches "x-ray" or "x-2-1"
  git -C "$1" for-each-ref --format='%(refname:short)' refs/heads | while IFS= read -r b; do
    case "${b#"$2"-}" in "$b" | '' | *[!0-9]*) ;; *) echo "$b" ;; esac
  done
}

is_safe() { # repo branch: every commit is on a remote, or its pull request is merged
  [ -z "$(git -C "$1" log -1 --format=%H "$2" --not --remotes)" ] || is_merged "$1" "$2"
}

is_merged() { # repo branch [base]: its pull request was merged from exactly this commit, into that base if one is given
  local oid
  oid="$(cd "$1" && gh pr list --head "$2" ${3:+--base "$3"} --state merged --json headRefOid --jq '.[0].headRefOid' 2>/dev/null)" || return 1
  [ -n "$oid" ] && [ "$oid" = "$(git -C "$1" rev-parse "$2")" ]
}

update_checkout() { # name checkout base env-script: bring a finished checkout to the base just fetched from origin.
  # The checkout is the user's: when in doubt, leave it and say why. It never fails the removal.
  local r="$1" src="$2" base="$3" env="$4" on f
  on="$(git -C "$src" branch --show-current)"
  [ -n "$on" ] || { note "$r: your checkout is on no branch, left as it is"; return 0; }
  # untracked files don't count: git refuses to overwrite them
  if [ -n "$(git -C "$src" status --porcelain --untracked-files=no)" ]; then
    note "$r: your checkout has uncommitted changes, left on $on"
    return 0
  fi
  if [ "$on" != "$base" ]; then
    is_merged "$src" "$on" "$base" || { note "$r: your checkout stays on $on, no pull request found that merged its last commit into $base"; return 0; }
    # a failing post-checkout hook makes git report an error after it has switched
    git -C "$src" switch -q --no-overwrite-ignore "$base" || [ "$(git -C "$src" branch --show-current)" = "$base" ] ||
      { note "$r: could not switch from $on to $base"; return 0; }
    note "$r: switched your checkout from $on to $base; $on is merged and can be deleted"
  fi
  # create copied these from here while they were untracked. Now that they are merged, git would refuse to overwrite them;
  # with the same content in the index it goes on
  for f in tightloop.json "$env"; do
    if [ -f "$src/$f" ] && [ -z "$(git -C "$src" ls-files -- "$f")" ] &&
      [ "$(git -C "$src" hash-object -- "$f")" = "$(git -C "$src" rev-parse -q --verify "refs/remotes/origin/$base:$f")" ]; then
      git -C "$src" add -- "$f" || true
    fi
  done
  if git -C "$src" merge -q --ff-only --no-overwrite-ignore "refs/remotes/origin/$base" >&2; then
    note "$r: $base is up to date"
  else
    for f in tightloop.json "$env"; do git -C "$src" reset -q -- "$f" || true; done
    note "$r: could not fast-forward $base, left as it is"
  fi
}

remove() {
  local id="" force="" a folder m prefix slot r path src b base env repos="" problems=""
  for a in "$@"; do case "$a" in --force) force=1 ;; -*) die "unknown option $a" ;; *) id="$a" ;; esac; done
  [ -n "$id" ] || die "which feature? worktree.sh remove <id>"
  folder="$(find_feature "$id")"
  [ -n "$folder" ] || die "no feature '$id'; see: worktree.sh list"
  [ "$(printf '%s\n' "$folder" | wc -l)" -eq 1 ] || die "'$id' fits several features; give the full id"
  for a in "$STATE"/*; do [ "$(cat "$a/feature" 2>/dev/null)" = "$folder" ] && slot="${a##*/}"; done
  m="$folder/$MARKER"
  if [ ! -f "$m" ]; then
    [ -n "$force" ] || die "$folder has no $MARKER, so its databases can't be dropped. Drop those starting with tl${slot}_ yourself, then use --force"
    rm -r "${STATE:?}/$slot"
    note "slot $slot is free again; run 'git worktree prune' in the repos"
    return
  fi
  prefix="$(jq -r .branch "$m")"

  while IFS=$'\t' read -r r path src base env; do
    # first, so a branch that was deleted on origin without a merge doesn't count as pushed
    if git -C "$src" remote get-url origin >/dev/null 2>&1; then
      if git -C "$src" fetch -q --prune origin </dev/null; then
        repos="$repos$r"$'\t'"$src"$'\t'"$base"$'\t'"$env"$'\n'
      else
        note "$r: could not fetch, so your checkout is not updated"
      fi
    fi
    if [ -e "$folder/$path/.git" ] && [ -n "$(git -C "$folder/$path" status --porcelain)" ]; then
      problems="$problems$r: uncommitted changes"$'\n'
    fi
    for b in $(own_branches "$src" "$prefix"); do
      is_safe "$src" "$b" || problems="$problems$r: $b has commits that were never pushed"$'\n'
    done
  done < <(jq -r '.repos[] | [.name, .path, .source, .base, .env] | @tsv' "$m")
  if [ -n "$problems" ] && [ -z "$force" ]; then
    printf '%s' "$problems" >&2
    die "nothing was removed. --force discards uncommitted changes and keeps unpushed branches"
  fi

  cd "$(jq -r '.repos[0].source' "$m")"
  while IFS= read -r r; do
    run_env down "$folder" "$r" >&2 || die "$r: the environment script could not clean up; nothing else was removed"
  done < <(jq -r '.repos[].name' "$m")
  while IFS=$'\t' read -r r path src; do
    if [ -e "$folder/$path/.git" ]; then git -C "$src" worktree remove --force "$folder/$path"; fi
    for b in $(own_branches "$src" "$prefix"); do
      if is_safe "$src" "$b"; then git -C "$src" branch -q -D "$b"; else note "$r: kept $b, it has unpushed commits"; fi
    done
    git -C "$src" update-ref -d "refs/tightloop/$(slug_of "$(jq -r .id "$m")")"
  done < <(jq -r '.repos[] | [.name, .path, .source] | @tsv' "$m")

  # only tightloop's own files and scratch output are left; a repo somebody put here is not ours to delete
  if find "$folder" -name .git | grep -q .; then die "$folder still holds a git repo that tightloop didn't make; look at it, then delete the folder"; fi
  rm -r "${folder:?}"
  rm -r "${STATE:?}/${slot:?}"
  rmdir "$(dirname "$folder")" 2>/dev/null || true
  echo "removed $id"
  printf '%s' "$repos" | while IFS=$'\t' read -r r src base env; do update_checkout "$r" "$src" "$base" "$env" </dev/null; done
}

approve() {
  local d="$PWD" m id home
  while [ "$d" != / ] && [ ! -f "$d/$MARKER" ]; do d="$(dirname "$d")"; done
  [ -f "$d/$MARKER" ] || die "not in a feature folder"
  m="$d/$MARKER"
  id="$(jq -r .id "$m")"
  home="$d/$(jq -r '.home as $h | .repos[] | select(.name == $h) | .path' "$m")"
  [ "$(front "$home/docs/work/$id/plan.md" status)" = approved ] || die "the plan's status is not approved"
  commit_plan "$d" "${1:-docs: change the plan of $(slug_of "$id")}"
}

cmd="${1:-}"
[ $# -gt 0 ] && shift
case "$cmd" in
  create | list | remove | approve) "$cmd" "$@" ;;
  env) show_env "$@" ;;
  *) usage; [ -z "$cmd" ] || exit 1 ;;
esac
