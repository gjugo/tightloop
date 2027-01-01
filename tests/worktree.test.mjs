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

test('env shows names and hosts of local env files, and no other value', (t) => {
  const w = shop(t);
  write(path.join(w.ui, '.env.production'), 'LIVE=hidden1\n');
  write(path.join(w.ui, 'app/.env.local'), [
    '# OLD=hidden2', 'export TOKEN=hidden3', 'EMPTY=', "DATABASE_URL='postgres://me:hidden4@db.example.com:5432/shop?x=hidden5'",
    'CACHE=redis://:hid@den6@127.0.0.1:6379/0 # hidden7', 'ODD=postgres://me:1234/hidden8@db.example.com/shop',
    'HOOK=https://hooks.example.com/hidden9', 'JDBC=jdbc:sqlserver://sql.local:1433;password=hidden10', 'SMTP_HOST=mail.example.com',
    'KEY="-----BEGIN KEY-----', 'hidden11=', '-----END KEY-----"', 'RAW=-----BEGIN KEY-----', 'hidden12=', '-----END KEY-----',
    'LAST=hidden13\r', 'BROKEN="hidden14', 'hidden15=', '',
  ].join('\n'));
  const r = w.wt('env', path.join(w.ui, 'app'));
  assert.equal(r.code, 0, r.all);
  assert.doesNotMatch(r.all, /hid|den6|1234/);
  assert.deepEqual(r.out.split('\n').map((l) => l.trim()), [
    '.env.production: not copied, named after production or staging', 'app/.env.local: copied by create, if git ignores it on the base branch too',
    'TOKEN', 'EMPTY (empty)', 'DATABASE_URL -> db.example.com:5432', 'CACHE -> 127.0.0.1:6379', 'ODD (a URL, its host is unclear)',
    'HOOK -> hooks.example.com', 'JDBC -> sql.local:1433', 'SMTP_HOST -> mail.example.com', 'KEY', 'RAW', 'LAST', 'BROKEN',
    '(the value of BROKEN never ends; names after it are not shown)',
  ]);
  assert.equal(w.wt('env', w.api).out, 'No local config files.');
});

test('env shows no part of a multi-line value, and the names after it', (t) => {
  const w = shop(t);
  write(path.join(w.ui, '.git/info/exclude'), '.env\n*.properties\n');
  write(path.join(w.ui, '.env'), [
    'app.key="-----BEGIN KEY-----', 'hidden1=', '"', 'JSON="{', ' \\"a\\": 1', 'hidden2=', '"', 'YAML: "x', 'hidden3=', '"', 'LAST=hidden4', '',
  ].join('\n'));
  write(path.join(w.ui, 'a.properties'), Buffer.from([
    'city=Z\xfcrich', 'pem=-----BEGIN KEY-----\\', '  hidden5=\\', '  -----END KEY-----', 'dir=C:\\\\tmp\\\\', 'password hidden6\\', '  hidden7=x',
    'a/b=hidden8\\', '  hidden9=x', '# hidden10\\', 'last=hidden11', '',
  ].join('\n'), 'latin1'));
  const r = w.wt('env', w.ui);
  assert.equal(r.code, 0, r.all);
  assert.doesNotMatch(r.all, /hidden/);
  assert.deepEqual(r.out.split('\n').filter((l) => l.startsWith('  ')).map((l) => l.trim()), [
    'app.key', 'JSON', 'YAML', 'LAST', 'city', 'pem (several lines, not read)', 'dir', 'last',
  ]);
});

test('env and create handle a byte order mark, escapes, other letters and links to production files', (t) => {
  const w = shop(t);
  write(path.join(w.ui, '.git/info/exclude'), '*.properties\n');
  w.git(w.ui, 'config', 'core.excludesFile', path.join(w.ui, '.git/info/exclude'));
  write(path.join(w.ui, 'a.properties'), '\ufefffirst.url=https://db.example.com/x\nurl=redis\\://hidden1\\u0040cache.example.com\n');
  write(path.join(w.ui, 'z\u00fcrich.properties'), 'x=hidden2\n');
  write(path.join(w.ui, 'app-prod.properties'), 'x=hidden3\n');
  fs.symlinkSync('app-prod.properties', path.join(w.ui, 'linked.properties'));
  const r = w.wt('env', w.ui);
  assert.equal(r.code, 0, r.all);
  assert.doesNotMatch(r.all, /hidden/);
  assert.match(r.out, /^  first\.url -> db\.example\.com$/m);
  assert.match(r.out, /^  url \(escaped characters, not read\)$/m);
  assert.match(r.out, /^z\u00fcrich\.properties: copied/m);
  assert.match(r.out, /^linked\.properties: not copied/m);
  w.add();
  const { out, code, all } = w.wt('create', ID);
  assert.equal(code, 0, all);
  assert.deepEqual(['a', 'z\u00fcrich', 'app-prod', 'linked'].filter((f) => has(out, 'ui', `${f}.properties`)), ['a', 'z\u00fcrich']);
});

test('env stops at shell code instead of guessing what is a name', (t) => {
  const w = shop(t);
  const names = (...lines) => {
    write(path.join(w.ui, '.envrc'), [...lines, 'hidden=', ''].join('\n'));
    const r = w.wt('env', w.ui);
    assert.equal(r.code, 0, r.all);
    assert.doesNotMatch(r.all, /hidden/);
    return r.out.split('\n').slice(1).map((l) => l.trim());
  };
  const stop = (n) => `(line ${n} is not plain KEY=value; nothing after it is shown)`;
  assert.deepEqual(names("export A=$(op read x) # it's fine", "B='b' # b", "export JWT=$(cat <<'E-1' | tr a b"), ['A', 'B', 'JWT', stop(3)]);
  for (const line of ["X=$'a", 'X="a"\'b', 'X=a"b', 'X=a`cat', 'X="a" Y="b']) assert.deepEqual(names(line), ['X', stop(1)], line);
  assert.deepEqual(names('cat > key.pem <<EOF'), [stop(1)]);
  assert.deepEqual(names('X="a', 'b" Y="c'), ['X', stop(2)]);
  assert.deepEqual(names('X="$(cat <<-END', 'hidden1=', 'END', ')"', 'LONG=\\', 'hidden2=', 'API_HOST=api.example.com', 'use nix'),
    ['X', 'LONG (several lines, not read)', 'API_HOST -> api.example.com', stop(8)]);
});

test('a link that reaches a production file over other links is not copied', (t) => {
  const w = shop(t);
  write(path.join(w.ui, '.env.production'), 'A=1\n');
  write(path.join(w.dir, 'live-production/settings'), 'A=1\n');
  fs.symlinkSync('.env.production', path.join(w.ui, '.env.shared'));
  fs.symlinkSync('.env.shared', path.join(w.ui, '.env'));
  fs.symlinkSync(path.join(w.dir, 'live-production'), path.join(w.dir, 'conf'));
  fs.symlinkSync('../conf/settings', path.join(w.ui, '.env.local'));
  write(path.join(w.dir, 'shared/settings'), 'A=1\n');
  fs.symlinkSync('../shared/settings', path.join(w.ui, '.env.test'));
  w.add();
  const { out, code, all } = w.wt('create', ID);
  assert.equal(code, 0, all);
  assert.deepEqual(['.env', '.env.shared', '.env.local', '.env.test'].filter((f) => has(out, 'ui', f)), ['.env.test']);
});

test('ignored Java and .NET config is copied too, and env reads .properties files', (t) => {
  const w = shop(t);
  const res = 'src/main/resources';
  const files = [`${res}/application.properties`, `${res}/application-prod.properties`, `${res}/application-local.yml`, 'appsettings.Development.json', 'notes.json'];
  write(path.join(w.ui, '.git/info/exclude'), files.join('\n'));
  write(path.join(w.ui, res, 'tracked.txt'), 'x\n');
  w.git(w.ui, 'add', '.');
  w.git(w.ui, 'commit', '-qm', 'resources');
  for (const f of files) write(path.join(w.ui, f), 'a: hidden0\n');
  write(path.join(w.ui, files[0]), [
    '# old=hidden1', '! old=hidden2', 'quarkus.datasource.jdbc.url=jdbc:postgresql://db.example.com:5432/shop?password=hidden3',
    '%dev.api-key = hidden4', 'mail.host: smtp.example.com', 'cache=redis\\://u\\:hidden5@127.0.0.1\\:6379', 'fallback=${URL:https://hidden6.example.com}',
    'long=hidden7\\', '  hidden8=x\\', '  hidden9=y', 'last=hidden10', '',
  ].join('\n'));
  const r = w.wt('env', w.ui);
  assert.equal(r.code, 0, r.all);
  assert.doesNotMatch(r.all, /hidden/);
  const lines = r.out.split('\n').map((l) => l.trim());
  const at = lines.indexOf(`${files[0]}: copied by create, if git ignores it on the base branch too`);
  assert.deepEqual(lines.slice(at + 1, at + 8), [
    'quarkus.datasource.jdbc.url -> db.example.com:5432', '%dev.api-key', 'mail.host -> smtp.example.com', 'cache -> 127.0.0.1:6379',
    'fallback (holds a URL, its host is unclear)', 'long (several lines, not read)', 'last',
  ]);
  assert.ok(lines.includes(`${files[1]}: not copied, named after production or staging`));
  assert.equal(lines.filter((l) => l === '(names and hosts are not shown for this format)').length, 2);
  w.add();
  const { out, code, all } = w.wt('create', ID);
  assert.equal(code, 0, all);
  assert.deepEqual(files.filter((f) => has(out, 'ui', f)), [files[0], files[2], files[3]]);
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
