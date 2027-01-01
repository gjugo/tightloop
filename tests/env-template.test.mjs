import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ROOT, read, world, write } from './helpers.mjs';

// Postgres tools whose databases are files in $DBS. They check the script's logic, not real SQL.
const ARGS = 'while [ $# -gt 0 ]; do case "$1" in -h|-p|-U|-v) shift ;; -d) shift; db="$1" ;; -*) ;; *) db="$1" ;; esac; shift; done\n';
const TOOLS = {
  createdb: `${ARGS}[ ! -e "$DBS/$db" ] && : > "$DBS/$db"`,
  dropdb: `${ARGS}rm -f "$DBS/$db"`,
  pg_dump: `${ARGS}cat "$DBS/$db"`,
  psql: `${ARGS}in="$(cat)"
case "$in" in
  *"where datname = "*) n="\${in##*= \\'}"; [ ! -e "$DBS/\${n%\\'}" ] || echo 1 ;;
  *starts_with*) p="\${in##*, \\'}"; ls "$DBS" | grep "^\${p%\\')}" || true ;;
  *) [ -z "$FAIL_COPY" ] || exit 1; printf '%s\\n' "$in" > "$DBS/$db" ;;
esac`,
  pnpm: ':',
};

function setup(t) {
  const w = world(t);
  for (const [name, body] of Object.entries(TOOLS)) {
    write(path.join(w.dir, 'bin', name), `#!/bin/sh\n${body}\n`);
    fs.chmodSync(path.join(w.dir, 'bin', name), 0o755);
  }
  Object.assign(w.env, { TIGHTLOOP_PORT_OFFSET: '200', TIGHTLOOP_DB_PREFIX: 'tl2_', FAIL_COPY: '' });
  write(path.join(w.env.DBS, 'shop'), 'rows\n');
  write(path.join(w.dir, '.env.local'), Buffer.from('PORT=3000\nCITY=Z\xfcrich\nKEEP=1\n', 'latin1'));
  const env = (cmd) => w.run(w.dir, 'bash', path.join(ROOT, 'skills/worktree/references/env-template.sh'), cmd);
  return { ...w, up: () => env('up'), down: () => env('down'), dbs: () => fs.readdirSync(w.env.DBS).sort() };
}

test('up copies the dev database, sets ports, and can run twice', (t) => {
  const w = setup(t);
  const r = w.up();
  assert.equal(r.code, 0, r.all);
  assert.match(r.out, /web http:\/\/localhost:3200/);
  assert.deepEqual(w.dbs(), ['shop', 'tl2_shop', 'tl2_shop_test']);
  assert.equal(read(w.env.DBS, 'tl2_shop'), 'rows\n');
  assert.equal(w.up().code, 0);
  const vars = read(w.dir, '.env.local');
  assert.match(vars, /^KEEP=1$/m);
  fs.rmSync(path.join(w.dir, '.env.local'));
  w.up();
  assert.equal(fs.statSync(path.join(w.dir, '.env.local')).mode & 0o777, 0o600);
  assert.deepEqual(vars.match(/^PORT=.*$/gm), ['PORT=3200']);
});

test('a copy that fails is not left behind half made', (t) => {
  const w = setup(t);
  w.env.FAIL_COPY = '1';
  assert.notEqual(w.up().code, 0);
  assert.deepEqual(w.dbs(), ['shop']);
});

test('down drops only what has the prefix, leftovers of tests too', (t) => {
  const w = setup(t);
  w.up();
  for (const n of ['tl2_worker_7', 'tl20_shop', 'tl1_shop']) write(path.join(w.env.DBS, n), '');
  assert.equal(w.down().code, 0);
  assert.deepEqual(w.dbs(), ['shop', 'tl1_shop', 'tl20_shop']);
  assert.equal(w.down().code, 0);
});
