#!/usr/bin/env bash
# scripts/worktree-env.sh: this repo's ports, databases and setup for one feature. tightloop runs it inside the
# feature's worktree with "up" or "down". Both can run twice.
#
# It gets:
#   TIGHTLOOP_PORT_OFFSET   add it to every usual port (100, 200, …)
#   TIGHTLOOP_DB_PREFIX     every database of the feature starts with it (tl1_, tl2_, …)
#   TIGHTLOOP_SOURCE        the user's own checkout of this repo, to copy local files from; never write there
#   TIGHTLOOP_FEATURE       the feature folder, with the other repos
#
# "up" prints one line per service on stdout: its address and how to start it. Agents read these lines. Send everything
# else to stderr.
set -euo pipefail
: "${TIGHTLOOP_PORT_OFFSET:?}" "${TIGHTLOOP_DB_PREFIX:?}"

# ---- change this part ----
WEB_PORT=$((3000 + TIGHTLOOP_PORT_OFFSET))
SOURCE_DB=shop
DEV_DB="${TIGHTLOOP_DB_PREFIX}shop"
TEST_DB="${TIGHTLOOP_DB_PREFIX}shop_test"
PG_HOST=127.0.0.1 PG_PORT=5432 PG_USER=postgres # local only, never staging or production; password in PGPASSWORD

# A local Postgres. In a container: pg() { local c="$1"; shift; docker exec -i shop-db "$c" -U "$PG_USER" "$@"; }
pg() { local c="$1"; shift; "$c" -h "$PG_HOST" -p "$PG_PORT" -U "$PG_USER" "$@"; }
# --------------------------

exists() { [ "$(echo "select 1 from pg_database where datname = '$1'" | pg psql -d postgres -tA)" = 1 ]; }

set_var() { # file key value: replace or add one line
  local rest=""
  [ -f "$1" ] && rest="$(LC_ALL=C grep -av "^$2=" "$1" || true)" # -a: a Latin-1 file is no binary
  (umask 077 && printf '%s\n' ${rest:+"$rest"} "$2=$3" >"$1") # a new file is private, an existing one keeps its mode
}

case "${1:-}" in
  up)
    if ! exists "$DEV_DB"; then
      pg createdb "$DEV_DB" >&2
      # a half-made copy would look finished next time
      pg pg_dump --no-owner "$SOURCE_DB" | pg psql -q -v ON_ERROR_STOP=1 -d "$DEV_DB" >&2 || { pg dropdb "$DEV_DB"; exit 1; }
    fi
    exists "$TEST_DB" || pg createdb "$TEST_DB" >&2
    set_var .env.local PORT "$WEB_PORT"
    set_var .env.local DATABASE_URL "postgres://$PG_USER@$PG_HOST:$PG_PORT/$DEV_DB"
    set_var .env.local TEST_DATABASE_URL "postgres://$PG_USER@$PG_HOST:$PG_PORT/$TEST_DB"
    pnpm install --frozen-lockfile >&2
    echo "web http://localhost:$WEB_PORT, start with \`pnpm dev\`"
    echo "databases $DEV_DB (a copy of $SOURCE_DB) and $TEST_DB (empty, for tests)"
    ;;
  down)
    # everything with the prefix, so databases that tests left behind go too
    echo "select datname from pg_database where starts_with(datname, '$TIGHTLOOP_DB_PREFIX')" |
      pg psql -d postgres -tA | while IFS= read -r db; do
      [ -z "$db" ] || pg dropdb --if-exists --force "$db" </dev/null
    done
    ;;
  *) echo "usage: $0 up|down" >&2; exit 1 ;;
esac
