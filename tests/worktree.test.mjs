import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ID, PLAN, WORKTREE, has, plan, read, world, write } from './helpers.mjs';

// "databases" are files in $DBS
const ENV_SCRIPT = `set -eu
case "$1" in
  up) touch "$DBS/\${TIGHTLOOP_DB_PREFIX}shop"; echo "PORT=$((3000 + TIGHTLOOP_PORT_OFFSET))" > .env.local; echo "web http://localhost:$((3000 + TIGHTLOOP_PORT_OFFSET))" ;;
  down) rm -f "$DBS/$TIGHTLOOP_DB_PREFIX"* ;;
esac
`;
const CONFIG = JSON.stringify({ repos: [{ name: 'api', path: '.', base: 'main' }, { name: 'ui', path: '../ui', base: 'main' }], mergeOrder: ['api', 'ui'] });

function shop(t) {
  const w = world(t);
  const api = w.repo('api', { 'scripts/worktree-env.sh': ENV_SCRIPT, 'tightloop.json': CONFIG });
  const ui = w.repo('ui');
  const add = (id = ID, text = PLAN) => write(path.join(api, 'docs/work', id, 'plan.md'), plan(id, text));
  const wt = (...args) => w.run(api, 'bash', WORKTREE, ...args);
  return { ...w, api, ui, add, wt };
}
const clean = (w) => [w.api, w.ui].map((r) => [w.git(r, 'branch', '--format=%(refname)'), w.git(r, 'worktree', 'list').split('\n').length, w.git(r, 'for-each-ref', 'refs/tightloop')]);

test('two features side by side; removing one leaves nothing of it and does not touch the other', (t) => {
  const w = shop(t);
  const other = '2026-12-31-saved-filters-2';
  w.add();
  w.add(other);
  const a = w.wt('create', ID);
  const b = w.wt('create', other);
  assert.equal(a.code, 0, a.all);
  assert.equal(b.code, 0, b.all);
  assert.equal(a.out, path.join(w.dir, 'api-features/saved-filters'));
  for (const f of ['api/README.md', 'ui/README.md', 'AGENTS.md', 'CLAUDE.md']) assert.ok(has(a.out, f), f);
  assert.match(read(a.out, 'AGENTS.md'), /api: web http:\/\/localhost:3100/);
  assert.match(read(b.out, 'AGENTS.md'), /api: web http:\/\/localhost:3200/);
  assert.deepEqual(fs.readdirSync(w.env.DBS).sort(), ['tl1_shop', 'tl2_shop']);
  // ui is first touched in phase 2, the home repo always from phase 1
  assert.equal(w.git(path.join(a.out, 'api'), 'branch', '--show-current'), 'feat/saved-filters-1');
  assert.equal(w.git(path.join(a.out, 'ui'), 'branch', '--show-current'), 'feat/saved-filters-2');
  const list = w.wt('list').out;
  assert.match(list, /saved-filters +approved .*\+100/);
  assert.match(list, /saved-filters-2 +approved .*\+200/);

  fs.writeFileSync(path.join(w.env.DBS, 'tl1_left_by_a_test'), '');
  for (const r of ['api', 'ui']) for (const n of [1, 2]) if (w.run(path.join(a.out, r), 'git', 'rev-parse', '-q', '--verify', `feat/saved-filters-${n}`).code === 0) w.git(path.join(a.out, r), 'push', '-q', 'origin', `feat/saved-filters-${n}`);
  const r = w.wt('remove', ID);
  assert.equal(r.code, 0, r.all);
  assert.ok(!has(a.out));
  assert.deepEqual(fs.readdirSync(w.env.DBS), ['tl2_shop']);
  assert.equal(w.git(w.api, 'branch', '--format=%(refname:short)'), 'feat/saved-filters-2-1\nmain');
  assert.ok(has(b.out, 'api/README.md'));

  assert.equal(w.wt('remove', other, '--force').code, 0);
  assert.deepEqual(fs.readdirSync(w.env.DBS), []);
  assert.deepEqual(fs.readdirSync(path.join(w.env.TIGHTLOOP_STATE, 'slots')), []);
});

test('the approved plan moves out of the checkout and is the first commit, kept under a ref', (t) => {
  const w = shop(t);
  w.add();
  const { out } = w.wt('create', ID);
  const at = path.join(out, 'api');
  assert.ok(!has(w.api, 'docs/work', ID));
  assert.equal(w.git(w.api, 'status', '--porcelain'), '');
  assert.equal(w.git(at, 'log', '--format=%s', 'origin/main..HEAD'), 'docs: plan saved-filters');
  assert.equal(w.git(at, 'rev-parse', 'refs/tightloop/saved-filters'), w.git(at, 'rev-parse', 'HEAD'));
});

test('a plan that is not approved, or names an unknown repo, makes nothing', (t) => {
  const w = shop(t);
  w.add(ID, PLAN.replace('status: approved', 'status: draft'));
  assert.match(w.wt('create', ID).err, /not approved/);
  w.add(ID, PLAN.replace('repo: ui', 'repo: web'));
  assert.match(w.wt('create', ID).err, /'web', which is not in tightloop.json/);
  assert.ok(!has(w.dir, 'api-features'));
  assert.ok(!has(w.env.TIGHTLOOP_STATE, 'slots/1'));
});

test('remove refuses unpushed and uncommitted work; --force keeps the unpushed branches', (t) => {
  const w = shop(t);
  w.add();
  const { out } = w.wt('create', ID);
  write(path.join(out, 'ui/new.txt'), 'x');
  const r = w.wt('remove', ID);
  assert.equal(r.code, 1);
  assert.match(r.err, /ui: uncommitted changes/);
  assert.match(r.err, /api: feat\/saved-filters-1 has commits that were never pushed/);
  assert.ok(has(out, 'ui/new.txt') && has(w.env.DBS, 'tl1_shop'));
  const f = w.wt('remove', ID, '--force');
  assert.equal(f.code, 0, f.all);
  assert.match(f.err, /kept feat\/saved-filters-1/);
  assert.ok(!has(out) && !has(w.env.DBS, 'tl1_shop'));
  assert.equal(w.git(w.api, 'show', 'feat/saved-filters-1:docs/work/' + ID + '/plan.md'), PLAN.trim());
  assert.equal(w.git(w.ui, 'branch', '--format=%(refname:short)'), 'main');
});

test('a squash-merged branch whose remote is gone counts as pushed', (t) => {
  const w = shop(t);
  w.add();
  const { out } = w.wt('create', ID);
  const at = path.join(out, 'api');
  w.setPrs([{ repo: 'api', number: 1, headRefName: 'feat/saved-filters-1', state: 'MERGED', headRefOid: w.git(at, 'rev-parse', 'HEAD') }]);
  const r = w.wt('remove', ID);
  assert.equal(r.code, 0, r.all);
  assert.deepEqual(clean(w), [['refs/heads/main', 1, ''], ['refs/heads/main', 1, '']]);
});

test('when the environment script fails, create goes on where it stopped', (t) => {
  const w = shop(t);
  w.add();
  w.env.DBS += '-missing';
  const r = w.wt('create', ID);
  assert.equal(r.code, 1);
  assert.match(r.err, /environment script failed/);
  fs.mkdirSync(w.env.DBS);
  const again = w.wt('create', ID);
  assert.equal(again.code, 0, again.all);
  assert.ok(has(w.env.DBS, 'tl1_shop'));
  assert.equal(w.git(path.join(again.out, 'api'), 'log', '--format=%s', 'origin/main..HEAD'), 'docs: plan saved-filters');
});

test('nothing is removed when the databases cannot be dropped', (t) => {
  const w = shop(t);
  w.add();
  const { out } = w.wt('create', ID);
  write(path.join(out, 'api/scripts/worktree-env.sh'), 'exit 3\n');
  assert.match(w.wt('remove', ID, '--force').err, /could not clean up/);
  assert.ok(has(out, 'api/README.md'));
});

test('local env files are copied, those of production and staging are not', (t) => {
  const w = shop(t);
  const files = ['.env', '.env.Production', '.env.staging.local', 'app/.env.test', 'deploy/production/.env', 'node_modules/x/.env', 'packages/products/.env', 'product-api/.env'];
  for (const f of files) write(path.join(w.ui, f), 'A=1\n');
  fs.chmodSync(path.join(w.ui, '.env'), 0o600);
  w.add();
  const { out } = w.wt('create', ID);
  assert.deepEqual(files.filter((f) => has(out, 'ui', f)), ['.env', 'app/.env.test', 'packages/products/.env', 'product-api/.env']);
  assert.equal(fs.statSync(path.join(out, 'ui/.env')).mode & 0o777, 0o600);
});

test('an env file that only the checkout ignores is not copied, or it could be committed', (t) => {
  const w = shop(t);
  write(path.join(w.ui, '.git/info/exclude'), '');
  write(path.join(w.ui, '.gitignore'), '.env*\n');
  w.git(w.ui, 'rm', '-q', '--cached', '.gitignore');
  w.git(w.ui, 'commit', '-qm', 'the branch ignores nothing');
  w.git(w.ui, 'push', '-q');
  write(path.join(w.ui, '.env'), 'A=1\n');
  w.add();
  const r = w.wt('create', ID);
  assert.equal(r.code, 0, r.all);
  assert.match(r.err, /git doesn't ignore it on this branch: .env/);
  assert.ok(!has(r.out, 'ui/.env'));
});

test('a base in tightloop.json that git would read as an option is refused', (t) => {
  const w = shop(t);
  write(path.join(w.api, 'tightloop.json'), CONFIG.replace('"base":"main"}]', '"base":"--upload-pack=touch x"}]'));
  w.add();
  assert.match(w.wt('create', ID).err, /is no branch name/);
});

test('one repo without tightloop.json or environment script; a new script comes along as its own commit', (t) => {
  const w = world(t);
  const solo = w.repo('solo');
  const text = PLAN.replace(/repo: (api|ui)/g, 'repo: solo').replace('type: feature', 'type: bug');
  write(path.join(solo, 'docs/work', ID, 'plan.md'), text);
  write(path.join(solo, 'scripts/worktree-env.sh'), ENV_SCRIPT);
  const { out, code, all } = w.run(solo, 'bash', WORKTREE, 'create', ID);
  assert.equal(code, 0, all);
  const at = path.join(out, 'solo');
  assert.equal(w.git(at, 'log', '--format=%s', 'origin/main..HEAD'), 'docs: plan saved-filters\nchore: add the worktree environment script');
  assert.equal(w.git(at, 'branch', '--show-current'), 'fix/saved-filters-1');
});

test('approve records a plan the user changed', (t) => {
  const w = shop(t);
  w.add();
  const at = path.join(w.wt('create', ID).out, 'api');
  const file = path.join(at, 'docs/work', ID, 'plan.md');
  write(file, PLAN.replace('A saved filter is returned', 'A saved filter is returned with its name'));
  assert.equal(w.run(at, 'bash', WORKTREE, 'approve').code, 0);
  assert.match(w.git(at, 'show', `refs/tightloop/saved-filters:docs/work/${ID}/plan.md`), /with its name/);
  assert.equal(w.git(at, 'status', '--porcelain'), '');
});
