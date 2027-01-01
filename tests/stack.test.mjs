import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { CHECK, ID, PLAN, STACK, WORKTREE, has, plan, read, world, write } from './helpers.mjs';

const CONFIG = JSON.stringify({ repos: [{ name: 'api', path: '.', base: 'main' }, { name: 'ui', path: '../ui', base: 'main' }] });
const entry = (title) => `## 2026-12-31: ${title}\n\nText of ${title}.\n\n`;
const ADR = (title, phase) => `# ${title}\n\n- Date: 2026-12-31\n- Status: accepted\n- Phase: ${phase}\n\n## Context\n\nWhy.\n\n    # a comment in code\n\n\`\`\`sh\n# another\n\`\`\`\n`;

/** A feature with both phases built: phase 1 in api, phase 2 in api and ui, each with an ADR and a changelog entry. */
function built(t) {
  const w = world(t);
  const api = w.repo('api', { 'tightloop.json': CONFIG, 'docs/adr/0001-first.md': '# 0001: First\n', 'src/a.txt': 'one\ntwo\nthree\n' });
  const ui = w.repo('ui');
  const work = path.join(api, 'docs/work', ID);
  write(path.join(work, 'plan.md'), plan().replace(/ADRs: .*/, 'ADRs: save-it (new), share-it (new)'));
  write(path.join(work, 'adr/save-it.md'), ADR('Filters are saved', 1));
  write(path.join(work, 'adr/share-it.md'), ADR('Filters are shared', 2));
  const folder = w.run(api, 'bash', WORKTREE, 'create', ID).out;
  const at = { api: path.join(folder, 'api'), ui: path.join(folder, 'ui') };
  const stack = (...a) => w.run(folder, 'bash', STACK, ...a);
  const check = (...a) => w.run(folder, 'bash', CHECK, ...a);
  const ok = (r) => { assert.equal(r.code, 0, r.all); return r; };
  const commit = (repo, msg) => { w.git(at[repo], 'add', '-A'); w.git(at[repo], 'commit', '-qm', msg); };
  const edit = (repo, file, fn) => write(path.join(at[repo], file), fn(has(at[repo], file) ? read(at[repo], file) : ''));
  const log = (repo, title) => edit(repo, 'CHANGELOG.md', (s) => s.replace('# Changelog\n\n', `# Changelog\n\n${entry(title)}`));
  const planFile = `docs/work/${ID}/plan.md`;
  const qa = (phase, verdict = 'pass') => {
    const code = ['api', 'ui'].map((r) => `${r}@${w.git(at[r], 'rev-parse', '--short', 'HEAD')}`).join(' ');
    edit('api', `docs/work/${ID}/qa.md`, (s) => `${s}## Round 1, phase ${phase}\n- Verdict: ${verdict}\n- Code: ${code}\n\n`);
  };
  const done = (...tasks) => edit('api', planFile, (s) => tasks.reduce((x, n) => x.replace(`- [ ] ${n} `, `- [x] ${n} `), s));

  ok(stack('start', '1'));
  edit('api', 'src/save.txt', () => 'save\n');
  done('T1');
  commit('api', 'feat: save');
  qa(1);
  ok(stack('adr', '1'));
  log('api', 'Save (ADR 0002)');
  commit('api', 'docs: phase 1');
  ok(stack('start', '2'));
  edit('api', 'src/share.txt', () => 'share\n');
  edit('ui', 'src/dialog.txt', () => 'dialog\n');
  done('T2', 'T3');
  commit('api', 'feat: share');
  commit('ui', 'feat: dialog');
  qa(2);
  ok(stack('adr', '2'));
  log('api', 'Share (ADR 0003, see ADR 0002)');
  log('ui', 'Dialog');
  commit('api', 'docs: phase 2');
  commit('ui', 'docs: phase 2');
  ok(stack('push'));
  w.setPrs([
    { repo: 'api', number: 1, headRefName: 'feat/saved-filters-1', baseRefName: 'main', state: 'OPEN', createdAt: '2027-01-01T09:00:00Z' },
    { repo: 'api', number: 2, headRefName: 'feat/saved-filters-2', baseRefName: 'feat/saved-filters-1', state: 'OPEN', createdAt: '2027-01-01T09:00:00Z' },
    { repo: 'ui', number: 1, headRefName: 'feat/saved-filters-2', baseRefName: 'main', state: 'OPEN', createdAt: '2027-01-01T09:00:00Z' },
  ]);

  /** What GitHub does when the user merges phase 1 of api: squash or merge commit, on a fresh clone. */
  const land = (how, { mergedAt = '2027-01-01T10:00:00Z' } = {}) => {
    const c = path.join(w.dir, 'github');
    if (!has(c)) w.git(w.dir, 'clone', '-q', 'api.git', 'github');
    w.git(c, 'pull', '-q');
    if (how === 'squash') { w.git(c, 'merge', '--squash', 'origin/feat/saved-filters-1'); w.git(c, 'commit', '-qm', 'Save (#1)'); } else w.git(c, 'merge', '-q', '--no-ff', '-m', 'Merge #1', 'origin/feat/saved-filters-1');
    w.git(c, 'push', '-q', 'origin', 'main');
    w.git(c, 'push', '-q', 'origin', '--delete', 'feat/saved-filters-1');
    w.setPrs(w.prs().map((p) => (p.repo === 'api' && p.number === 1 ? { ...p, state: 'MERGED', mergedAt } : p)));
  };
  /** Somebody else's change, straight on api's main. */
  const other = (files) => {
    const c = path.join(w.dir, 'other');
    if (!has(c)) w.git(w.dir, 'clone', '-q', 'api.git', 'other');
    w.git(c, 'pull', '-q');
    for (const [f, fn] of Object.entries(files)) write(path.join(c, f), fn(has(c, f) ? read(c, f) : ''));
    w.git(c, 'add', '-A');
    w.git(c, 'commit', '-qm', 'other');
    w.git(c, 'push', '-q', 'origin', 'main');
  };
  const subjects = (repo, range) => w.git(at[repo], 'log', '--format=%s', '--reverse', range).split('\n').filter(Boolean);
  return { ...w, folder, at, stack, check, ok, commit, edit, log, qa, done, land, other, subjects, planFile };
}
const B1 = 'feat/saved-filters-1', B2 = 'feat/saved-filters-2';

test('each phase stands on the one before; both pass the check', (t) => {
  const w = built(t);
  assert.deepEqual(w.subjects('api', `${B1}..${B2}`), ['feat: share', 'docs: phase 2']);
  assert.ok(has(w.at.api, 'docs/adr/0002-save-it.md') && has(w.at.api, 'docs/adr/0003-share-it.md'));
  assert.match(read(w.at.api, 'docs/adr/0002-save-it.md'), /^# 0002: Filters are saved\n\n- Date: .*\n- Status: accepted\n\n/);
  assert.match(read(w.at.api, 'docs/adr/0002-save-it.md'), /^# another$/m); // only the title gets the number
  assert.match(read(w.at.api, w.planFile), /ADRs: 0002-save-it \(new\), 0003-share-it \(new\)/);
  assert.match(w.stack('status').out, /api: feat\/saved-filters-2, base feat\/saved-filters-1, PR #2 open/);
  w.ok(w.check('2'));
});

test('news on the base branch does not stop a push, a merged phase below does', (t) => {
  const w = built(t);
  w.other({ 'src/b.txt': () => 'b\n' });
  w.git(w.at.api, 'fetch', '-q');
  w.edit('api', 'src/share.txt', () => 'share more\n');
  w.commit('api', 'fix: share more');
  assert.match(w.ok(w.stack('push')).out, /api: pushed feat\/saved-filters-2/);
  w.land('squash');
  w.git(w.at.api, 'fetch', '-q');
  const r = w.stack('push');
  assert.equal(r.code, 1);
  assert.match(r.all, /feat\/saved-filters-2 is not on top of origin\/main; run restack first/);
});

for (const how of ['squash', 'merge commit']) {
  test(`after a ${how}, the next phase moves to main with only its own commits`, (t) => {
    const w = built(t);
    w.land(how === 'squash' ? 'squash' : 'merge');
    const r = w.ok(w.stack('restack'));
    assert.match(r.out, /feat\/saved-filters-1 is merged/);
    assert.doesNotMatch(r.err, /merged without/);
    assert.deepEqual(w.subjects('api', `origin/main..${B2}`), ['feat: share', 'docs: phase 2']);
    assert.equal(w.git(w.at.api, 'diff', '--name-only', 'origin/main', B2, '--', 'src'), 'src/share.txt');
    w.ok(w.stack('push'));
    assert.equal(w.prs().find((p) => p.number === 2).baseRefName, 'main');
    assert.equal(w.git(w.at.api, 'rev-parse', B2), w.git(path.join(w.dir, 'api.git'), 'rev-parse', B2));
    w.ok(w.check('2')); // the same code as QA tested
  });
}

test('changes requested on the lowest pull request reach the phases above', (t) => {
  const w = built(t);
  w.ok(w.stack('start', '1'));
  w.edit('api', 'src/save.txt', () => 'save, better\n');
  w.commit('api', 'fix: review');
  w.ok(w.stack('restack'));
  assert.equal(w.git(w.at.api, 'show', `${B2}:src/save.txt`), 'save, better');
  assert.deepEqual(w.subjects('api', `${B1}..${B2}`), ['feat: share', 'docs: phase 2']);
  assert.equal(w.git(w.at.api, 'branch', '--show-current'), B1);
  w.ok(w.stack('push'));
  assert.match(w.check('2').err, /feat\/saved-filters-2 is not checked out/);
  w.ok(w.stack('start', '2'));
  assert.match(w.check('2').out, /api: the code changed after QA: src\/save.txt/);
});

test('ADR numbers taken by the base branch: both phases renumber, with their links, and nothing else', (t) => {
  const w = built(t);
  w.other({
    'docs/adr/0002-other.md': () => '# 0002: Other\n',
    'CHANGELOG.md': (s) => s.replace('# Changelog\n\n', `# Changelog\n\n${entry('Other (ADR 0002)')}`),
  });
  w.ok(w.stack('restack'));
  const show = (b, f) => w.git(w.at.api, 'show', `${b}:${f}`);
  const adrs = (b) => w.git(w.at.api, 'ls-tree', '--name-only', b, 'docs/adr/').split('\n').map((f) => path.basename(f, '.md'));
  assert.deepEqual(adrs(B1), ['0001-first', '0002-other', '0003-save-it']);
  assert.deepEqual(adrs(B2), ['0001-first', '0002-other', '0003-save-it', '0004-share-it']);
  assert.match(show(B1, 'docs/adr/0003-save-it.md'), /^# 0003: Filters are saved/);
  assert.match(show(B2, 'docs/adr/0004-share-it.md'), /^# 0004: Filters are shared/);
  const log = show(B2, 'CHANGELOG.md');
  assert.deepEqual(log.match(/^## .*$/gm), ['## 2026-12-31: Share (ADR 0004, see ADR 0003)', '## 2026-12-31: Save (ADR 0003)', '## 2026-12-31: Other (ADR 0002)', '## 2026-12-01: Start']);
  assert.match(show(B2, w.planFile), /ADRs: 0003-save-it \(new\), 0004-share-it \(new\)/);
  w.ok(w.stack('push'));
  w.ok(w.check('2'));
  assert.match(w.stack('restack').out, /feat\/saved-filters-2 is up to date/);
});

test('a record that this feature supersedes points at the new number', (t) => {
  const w = built(t);
  w.ok(w.stack('start', '1'));
  w.edit('api', 'docs/adr/0001-first.md', () => '# 0001: First\n\n- Status: superseded by 0002\n');
  w.commit('api', 'docs: supersede');
  w.other({ 'docs/adr/0002-other.md': () => '# 0002: Other\n' });
  w.ok(w.stack('restack'));
  for (const b of [B1, B2]) assert.match(w.git(w.at.api, 'show', `${b}:docs/adr/0001-first.md`), /^- Status: superseded by 0003$/m, b);
});

test('a slug that ends like another one gets its own number in the plan', (t) => {
  const w = world(t);
  const solo = w.repo('solo');
  const work = path.join(solo, 'docs/work', ID);
  write(path.join(work, 'plan.md'), PLAN.replace(/repo: (api|ui)/g, 'repo: solo').replace(/ADRs: .*/, 'ADRs: auto-save-it (new), save-it (new)'));
  for (const s of ['auto-save-it', 'save-it']) write(path.join(work, `adr/${s}.md`), ADR(s, 1));
  const folder = w.run(solo, 'bash', WORKTREE, 'create', ID).out;
  assert.equal(w.run(folder, 'bash', STACK, 'adr', '1').code, 0);
  assert.match(read(folder, 'solo/docs/adr/README.md'), /^# Architecture decision records\n/); // the repo's first record brings it
  assert.match(read(folder, 'solo/docs/work', ID, 'plan.md'), /^ADRs: 0001-auto-save-it \(new\), 0002-save-it \(new\)$/m);
});

test('changelog entries are both kept, each whole, the branch\'s first', (t) => {
  const w = built(t);
  w.other({ 'CHANGELOG.md': (s) => s.replace('# Changelog\n\n', `# Changelog\n\n${entry('Other')}`) });
  w.ok(w.stack('restack'));
  assert.equal(w.git(w.at.api, 'show', `${B1}:CHANGELOG.md`), `# Changelog\n\n${entry('Save (ADR 0002)')}${entry('Other')}## 2026-12-01: Start\n\nThe first version.`);
});

test('a changelog entry that was changed below replaces the old one above', (t) => {
  const w = built(t);
  w.ok(w.stack('start', '1'));
  w.edit('api', 'CHANGELOG.md', (s) => s.replace(entry('Save (ADR 0002)'), entry('Save, better (ADR 0002)')));
  w.commit('api', 'docs: better');
  w.ok(w.stack('restack'));
  assert.equal(w.git(w.at.api, 'show', `${B2}:CHANGELOG.md`), `# Changelog\n\n${entry('Share (ADR 0003, see ADR 0002)')}${entry('Save, better (ADR 0002)')}## 2026-12-01: Start\n\nThe first version.`);
});

test('a real conflict stops the restack, and it goes on after it was resolved', (t) => {
  const w = built(t);
  w.other({ 'src/save.txt': () => 'theirs\n' });
  const r = w.stack('restack');
  assert.equal(r.code, 1);
  assert.match(r.err, /feat\/saved-filters-1 conflicts in src\/save.txt/);
  assert.match(w.stack('restack').err, /a rebase is waiting/);
  assert.match(w.stack('push').err, /a rebase is waiting/);
  write(path.join(w.at.api, 'src/save.txt'), 'both\n');
  w.git(w.at.api, 'add', '-A');
  w.git(w.at.api, '-c', 'core.editor=true', 'rebase', '--continue');
  w.ok(w.stack('restack'));
  assert.equal(w.git(w.at.api, 'show', `${B2}:src/save.txt`), 'both');
  assert.equal(w.git(w.at.api, 'branch', '--show-current'), B2); // where it was before the conflict
  assert.deepEqual(w.subjects('api', `${B1}..${B2}`), ['feat: share', 'docs: phase 2']);
});

test('commits the user pushed to a branch are taken over, never overwritten', (t) => {
  const w = built(t);
  const c = path.join(w.dir, 'user');
  w.git(w.dir, 'clone', '-q', '-b', B1, 'api.git', 'user');
  write(path.join(c, 'src/user.txt'), 'by hand\n');
  w.git(c, 'add', '-A');
  w.git(c, 'commit', '-qm', 'by hand');
  w.git(c, 'push', '-q');
  w.edit('api', 'src/share.txt', () => 'share more\n');
  w.commit('api', 'feat: more');
  w.ok(w.stack('restack'));
  assert.equal(w.git(w.at.api, 'show', `${B2}:src/user.txt`), 'by hand');
  w.ok(w.stack('push'));
  // now both sides have a commit of their own: stop instead of guessing
  write(path.join(c, 'src/user.txt'), 'by hand again\n');
  w.git(c, 'commit', '-qam', 'again');
  w.git(c, 'push', '-q');
  w.ok(w.stack('start', '1'));
  w.edit('api', 'src/save.txt', () => 'x\n');
  w.commit('api', 'fix: mine');
  assert.match(w.stack('push').err, /was not pushed/);
  assert.match(w.stack('restack').err, /has commits that are not in the local branch/);
});

test('push refuses to overwrite commits that a fetch elsewhere has already brought in', (t) => {
  const w = built(t);
  const c = path.join(w.dir, 'user');
  w.git(w.dir, 'clone', '-q', '-b', B1, 'api.git', 'user');
  write(path.join(c, 'src/user.txt'), 'by hand\n');
  w.git(c, 'add', '-A');
  w.git(c, 'commit', '-qm', 'by hand');
  w.git(c, 'push', '-q');
  w.git(path.join(w.dir, 'api'), 'fetch', '-q'); // the user's checkout shares its remote branches with the worktree
  assert.match(w.stack('push').err, /origin\/feat\/saved-filters-1 has commits/);
  w.ok(w.stack('restack'));
  w.ok(w.stack('push'));
  assert.equal(w.git(path.join(w.dir, 'api.git'), 'show', `${B2}:src/user.txt`), 'by hand');
});

test('a branch pushed without stack.sh can still be restacked and pushed', (t) => {
  const w = built(t);
  w.edit('api', 'src/share.txt', () => 'share more\n');
  w.commit('api', 'feat: more');
  w.git(w.at.api, 'push', '-q', 'origin', B2);
  w.other({ 'src/other.txt': () => 'other\n' });
  w.ok(w.stack('restack'));
  w.ok(w.stack('restack'));
  w.ok(w.stack('push'));
});

test('a merged pull request of an earlier feature with the same slug says nothing about this one', (t) => {
  const w = built(t);
  w.setPrs([{ repo: 'api', number: 1, headRefName: B1, baseRefName: 'main', state: 'MERGED', createdAt: '2026-03-01T10:00:00Z', mergedAt: '2026-03-02T10:00:00Z' }]);
  const { out } = w.ok(w.stack('status'));
  assert.match(out, /api: feat\/saved-filters-1, base main, no PR/);
  assert.match(out, /api: feat\/saved-filters-2, base feat\/saved-filters-1/);
});

test('when GitHub cannot be asked, nothing is taken for unmerged', (t) => {
  const w = built(t);
  w.land('squash');
  w.setPrs('HTTP 502: Bad gateway');
  const before = w.git(w.at.api, 'rev-parse', B1, B2);
  for (const cmd of ['status', 'restack', 'push']) {
    const r = w.stack(cmd);
    assert.equal(r.code, 1, cmd);
    assert.match(r.err, /HTTP 502/, cmd);
  }
  assert.equal(w.git(w.at.api, 'rev-parse', B1, B2), before);
  // a repo that isn't on GitHub has no pull requests, and that is no error
  w.setPrs('none of the git remotes configured for this repository point to a known GitHub host');
  assert.match(w.ok(w.stack('status')).out, /no PR/);
});

test('a phase that was merged without a local fix says so', (t) => {
  const w = built(t);
  w.ok(w.stack('start', '1'));
  w.edit('api', 'src/save.txt', () => 'save, better\n');
  w.commit('api', 'fix: review');
  w.land('squash');
  assert.match(w.ok(w.stack('restack')).err, /feat\/saved-filters-1 was merged without .* fix: review/);
});

test('a phase merged into a branch that had already landed is not taken for merged', (t) => {
  const w = built(t);
  w.land('squash');
  w.setPrs(w.prs().map((p) => (p.repo === 'api' && p.number === 2 ? { ...p, state: 'MERGED', mergedAt: '2027-01-02T10:00:00Z' } : p)));
  const r = w.ok(w.stack('restack'));
  assert.match(r.err, /not on the base branch. It needs a new pull request/);
  assert.deepEqual(w.subjects('api', `origin/main..${B2}`), ['feat: share', 'docs: phase 2']);
});

test('a phase marked as merged by hand: only in the named repo, and local commits left out are named', (t) => {
  const w = built(t);
  const merged = (repo) => w.run(w.at[repo], 'git', 'config', 'branch.feat/saved-filters-2.tightloop-merged').out;
  w.edit('ui', 'src/late.txt', () => 'late\n');
  w.commit('ui', 'fix: late');
  assert.match(w.ok(w.stack('merged', '2', 'ui')).err, /ui: feat\/saved-filters-2 was merged without these local commits: \w+ fix: late/);
  assert.deepEqual([merged('ui'), merged('api')], ['true', '']);
  assert.match(w.stack('merged', '2', 'nope').err, /no repo 'nope'/);
  w.ok(w.stack('merged', '2'));
  assert.equal(merged('api'), 'true');
});

test('status warns about CI that skips stacked pull requests', (t) => {
  const w = built(t);
  w.edit('api', '.github/workflows/ci.yml', () => 'on:\n  pull_request:\n    branches: [main]\njobs: {}\n');
  w.edit('api', '.github/workflows/all.yml', () => 'on:\n  pull_request:\n  push:\n    branches: [main]\n');
  const { out } = w.stack('status');
  assert.match(out, /ci.yml runs only for/);
  assert.doesNotMatch(out, /all.yml/);
});

test('the check names everything that is missing', (t) => {
  const w = built(t);
  const fails = (change, message) => {
    const head = w.git(w.at.api, 'rev-parse', 'HEAD');
    change();
    if (w.git(w.at.api, 'status', '--porcelain')) w.commit('api', 'x');
    const r = w.check();
    assert.equal(r.code, 1, `should fail: ${message}`);
    assert.match(r.out, message);
    assert.equal(r.out.split('\n').length, 1, r.out); // that, and nothing else
    w.git(w.at.api, 'reset', '-q', '--hard', head);
  };
  w.ok(w.check());
  fails(() => w.edit('api', w.planFile, (s) => s.replace('[x] T2', '[~] T2')), /not done: T2 Endpoint/);
  fails(() => w.edit('api', w.planFile, (s) => s.replace('A shared filter opens', 'A shared filter exists')), /criteria differ from the approved plan/);
  fails(() => w.edit('api', w.planFile, (s) => s.replace('A shared filter opens', 'A shared filter opens\n  for some users')), /criteria differ/);
  fails(() => w.qa(2, 'fail'), /last QA round of phase 2 says 'fail'/);
  fails(() => w.edit('api', `docs/work/${ID}/qa.md`, (s) => s.replace('phase 2', 'phase 3')), /no round for phase 2/);
  fails(() => w.edit('api', 'src/a.txt', () => 'late\n'), /api: the code changed after QA: src\/a.txt/);
  fails(() => w.edit('api', 'docs/guide.md', () => 'late\n'), /the code changed after QA: docs\/guide.md/);
  fails(() => w.edit('api', `docs/work/${ID}/adr/late.md`, () => ADR('Late', 2)), /ADR draft without a number: late.md/);
  fails(() => w.edit('api', 'docs/adr/0003-twice.md', () => '# 0003: Twice\n'), /two ADRs have the number 0003/);
  fails(() => w.edit('api', 'docs/adr/0009-odd.md', () => '# 0008: Odd\n'), /title of docs\/adr\/0009-odd.md/);
  fails(() => w.edit('api', 'CHANGELOG.md', (s) => s.replace(/## .*Share[\s\S]*?(?=## )/, '')), /api: no new entry in CHANGELOG.md/);
  write(path.join(w.at.ui, 'x'), 'x');
  assert.match(w.check().out, /ui: uncommitted changes/);
});

test('--after-qa sees what QA changed besides its report', (t) => {
  const w = built(t);
  w.qa(2);
  w.ok(w.check('--after-qa'));
  write(path.join(w.at.ui, 'src/dialog.txt'), 'fixed by QA\n');
  assert.match(w.check('--after-qa').out, /ui: QA changed src\/dialog.txt/);
});
