import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ID, PLAN, ROOT, WORKTREE, read, world, write } from '../tests/helpers.mjs';

function setup(t, base) {
  const w = world(t, base);
  const solo = w.repo('solo');
  write(path.join(solo, 'docs/work', ID, 'plan.md'), PLAN.replace(/repo: (api|ui)/g, 'repo: solo'));
  const folder = w.run(solo, 'bash', WORKTREE, 'create', ID).out;
  const call = (tool_name, tool_input, { dir = folder, cwd = dir, env = {} } = {}) => {
    const r = spawnSync('/bin/sh', [path.join(ROOT, 'hooks/guard.sh')], { cwd, encoding: 'utf8', input: JSON.stringify({ cwd, tool_name, tool_input }), env: { ...w.env, CLAUDE_PROJECT_DIR: dir, ...env } });
    return { ...r, why: r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.permissionDecisionReason : r.status ? `failed: ${r.stderr}` : '' };
  };
  const bash = (command, o) => call('Bash', { command }, o).why;
  return { ...w, solo, folder, call, bash };
}

test('pushes: only the feature\'s own branches, by name, never by force', (t) => {
  const { bash } = setup(t);
  for (const c of [
    'git push origin feat/saved-filters-1',
    'git push -u origin feat/saved-filters-12 2>&1 | tail -3',
    'cd solo && git -C . push --force-with-lease origin HEAD:refs/heads/feat/saved-filters-2',
    'git commit -m "never git push origin main; gh pr merge"',
    'echo "git push origin main"',
    'git log --oneline # git push origin main',
    "cat > notes.md <<'EOF'\ngit push origin main\nEOF",
    'git stash push -m x',
    'git status',
    'timeout 60 git status', 'git push origin feat/saved-filters-1 > out.txt',
    "bash <<'EOF'\ngit status\nEOF",
    "git commit -m \"$(cat <<'EOF'\n1) it's \"done\"\ngit push origin main\nEOF\n)\"",
    "git commit -F - <<'EOF'\nDon't run `git push origin main`\nEOF",
    "git commit -m $'it\\'s; git push origin main'", '2>/dev/null git push origin feat/saved-filters-1', 'git push origin feat/saved-filters-1 >&2', 'echo "a > b" > git',
  ]) assert.equal(bash(c), '', c);
  for (const c of [
    'git push', 'git push origin', 'git push origin main', 'git push origin HEAD', 'git push origin HEAD:main',
    'git push origin feat/saved-filters', 'git push origin feat/saved-filters-1x', 'git push origin feat/other-1',
    'git push origin feat/saved-filters-1 main', 'git push origin :feat/saved-filters-1', 'git push origin --delete feat/saved-filters-1',
    'git push --force origin feat/saved-filters-1', 'git push -uf origin feat/saved-filters-1', 'git push origin +feat/saved-filters-1',
    'git push --all origin', 'git push --mirror origin', 'git push origin "$BRANCH"',
    'npm test && git push origin main', 'npm test; git push origin main', '(git push origin main)', 'if true; then git push origin main; fi',
    'x=$(git push origin main)', 'echo "`git push origin main`"', 'bash -c "git push origin main"', 'eval "git push origin main"',
    'GIT_TRACE=1 git push origin main', 'env A=1 git push origin main', '/usr/bin/git push origin main', 'git -c a.b=c -C solo push origin main',
    'git \\\n push origin main', '"git" push origin ma"in"', 'cat <<EOF\nhi\nEOF\ngit push origin main', 'git push origin main &',
    'timeout 60 git push origin main', 'timeout -k 5 60 git push origin main', 'env -u X git push origin main', 'stdbuf -oL git push origin main', 'sudo -u me git push origin main',
    'echo main | xargs -n 1 git push origin', 'bash <<EOF\ngit push origin main\nEOF', "sh -s <<'EOF'\ngit push origin main\nEOF", 'cat <<EOF | bash\ngit push origin main\nEOF',
    'echo "use <<EOF"\ngit push origin main\necho EOF', "cat <<'EOF'\nsay EOF\nEOF\ngit push origin main", '(cd solo; (git push origin main))', 'echo $(echo ")"; git push origin main)', "cat <<-'EOF'\n\tx\n\tEOF\ngit push origin main",
    "cat <<'E O'\nx\nE O\ngit push origin main", "cat <<E'O'F\nx\nEOF\ngit push origin main", 'echo $((1<<2))\ngit push origin main', 'git --config-env=alias.p=P p origin main', 'GIT_CONFIG_COUNT=1 git p',
    '((x=1<<EOF))\ngit push origin main\nEOF', 'echo $((1<<EOF))\ngit push origin main\nEOF', 'git --config-env user.name=HOME push origin main', 'git -c include.path=/tmp/c p origin main',
    "bash -c $'x\\ngit push origin main'", "$'\\x67it' push origin main", 'bash -c -o errexit "git push origin main"', 'bash -Cc "git push origin main"', '<<< x git push origin main', '<<< "git push origin main" bash', '{fd}>out git push origin main',
    'env A=git git push origin main', 'time bash -c true git push origin main', 'git -c alias.p=push p origin main',
    'cat <<EOF\n$(git push origin main)\nEOF', 'bash <<< "git push origin main"', "cat <<'A'\nx\nA\ngit push origin main",
    "git commit -m $'it\\'s done' && git push origin main", '>out.txt git push origin main', '2>&1 git push origin main', '2> out.txt git push origin main', 'git push origin main&>out.txt',
  ]) assert.match(bash(c), /^tightloop: /, c);
});

test('text given to a shell is read, however the shell is called', (t) => {
  const { bash } = setup(t);
  for (const c of ['bash -ceu "git push origin main"', 'bash -c -e "git push origin main"', 'dash -c "git push origin main"', 'ksh -c "git push origin main"']) assert.match(bash(c), /only its own branches/, c);
  assert.equal(bash('bash -ceu "git status"'), '');
});

test('a heredoc that ends together with its $( ) hides nothing after it', (t) => {
  const { bash } = setup(t);
  const c = "git commit -m \"$(cat <<'EOF'\nit's done\nEOF)\"\n";
  assert.match(bash(`${c}git push origin main`), /only its own branches/);
  assert.equal(bash(`${c}git status`), '');
});

test('no gh aliases, as no git aliases', (t) => {
  const { bash } = setup(t);
  for (const c of ["gh alias set m 'pr merge' && gh m 1", 'gh alias set --shell m "gh pr merge"', 'gh alias import x.yml']) assert.match(bash(c), /no gh aliases/, c);
  assert.equal(bash('gh alias list'), '');
});

test('hooks.json also works where only its command is read, as in Codex, and does nothing there', (t) => {
  const { folder, env } = setup(t);
  const [hook] = JSON.parse(read(ROOT, 'hooks/hooks.json')).hooks.PreToolUse[0].hooks;
  const run = (more) => {
    const e = { ...env, CLAUDE_PLUGIN_ROOT: ROOT, ...more };
    if (!more.CLAUDE_PROJECT_DIR) delete e.CLAUDE_PROJECT_DIR;
    return spawnSync('/bin/sh', ['-c', hook.command], { cwd: folder, encoding: 'utf8', input: JSON.stringify({ cwd: folder, tool_name: 'Bash', tool_input: { command: 'git push origin main; $(touch ran)' } }), env: e });
  };
  const codex = run({});
  assert.deepEqual([codex.status, codex.stdout, codex.stderr], [0, '', '']);
  assert.ok(!fs.existsSync(path.join(folder, 'ran')));
  assert.match(run({ CLAUDE_PROJECT_DIR: folder }).stdout, /only its own branches/);
});

test('merging is the user\'s', (t) => {
  const { bash } = setup(t);
  for (const c of ['gh pr merge 1', 'gh pr merge --auto --squash', 'gh -R a/b pr merge 1', 'cd solo && gh pr merge', 'gh api -X PUT repos/a/b/pulls/1/merge', 'gh api repos/a/b/merges -f base=main', "gh api graphql -f query='mutation { mergePullRequest(input: {}) { x } }'",
    'gh api -XPATCH repos/a/b/git/refs/heads/main -f sha=1', 'gh api --method=DELETE repos/a/b/git/refs/heads/x', 'gh api repos/a/b/pulls -f head=x -f base=main', 'gh api repos/a/b/issues/1 --input x.json', 'gh api graphql --input q.json',
    'gh api graphql -F query=@q.graphql', 'gh api graphql -f query="$Q"', 'gh api graphql -f query="query { x } $Q"',
    // words that look harmless, in the wrong place
    'gh api -X PUT repos/a/b/pulls/1/merge -f x=/comments', 'gh api -X PUT repos/a/b/pulls/1/merge -H /pulls/1/comments', 'gh api -iX PUT repos/a/b/pulls/1/merge', 'gh api -X GET -X PUT repos/a/b/pulls/1/merge',
    'gh api -X DELETE repos/a/b/issues/comments/1', 'gh -R a/b api -X PUT repos/a/b/pulls/1/merge', 'gh pr -R a/b merge 1',
    "gh api graphql -f query='mutation { resolveReviewThread(input: {}) { x } a: mergePullRequest(input: {}) { x } }'", "gh api graphql -f query='mutation { updateRef(input: {}) { x } }'"]) assert.match(bash(c), /only the user merges/, c);
  for (const c of ["gh api graphql -F owner=a -f query='query($owner: String!) { repository(owner: $owner, name: \"b\") { id } }'", 'gh pr view 1 --json mergeable', 'gh pr list --state merged', 'gh api repos/a/b/pulls/1', 'gh run list', 'gh api -X GET search/issues -f q=x', 'gh api repos/a/b/pulls/1/comments/5/replies -f body=Done',
    "gh api graphql -f query='query { repository(owner: \"a\", name: \"b\") { pullRequest(number: 1) { mergeable mergedAt headRefName } } }'", 'gh api repos/{owner}/{repo}/issues/1/comments -f body=Done', "gh api repos/a/b/pulls --jq '.[].number' > out.json", 'gh api --paginate repos/a/b/pulls/1/comments']) assert.equal(bash(c), '', c);
});

test('a pull request needs a passed check, a draft does not', (t) => {
  const { bash } = setup(t);
  for (const c of ['gh pr create --head feat/saved-filters-1 --title x', 'gh pr new -Hfeat/saved-filters-1', 'gh pr ready feat/saved-filters-1']) assert.match(bash(c), /check.sh says:[\s\S]*not done: T1/, c);
  // which phase to check has to be in the command
  for (const c of ['gh pr create --title x --body y', 'gh pr create --head main', 'gh pr ready', 'gh pr ready 1', 'gh pr create --title --draft', 'gh pr create -H feat/saved-filters-1 --head main']) assert.match(bash(c), /name the branch/, c);
  for (const c of ['gh pr create -fd', 'gh pr create --draft=false --head feat/saved-filters-1', 'gh pr ready --nope feat/saved-filters-1']) assert.match(bash(c), /usual options/, c);
  for (const c of ['gh pr create --draft --title x', 'gh pr create -d', 'gh pr ready 1 --undo', 'gh pr edit 1 --base main']) assert.equal(bash(c), '', c);
});

test('a pull request goes through once the check passes', (t) => {
  const { folder, git, bash } = setup(t);
  const at = path.join(folder, 'solo');
  const work = path.join(at, 'docs/work', ID);
  write(path.join(work, 'plan.md'), read(work, 'plan.md').replace('- [ ] T1', '- [x] T1'));
  write(path.join(work, 'qa.md'), `## Round 1, phase 1\n- Verdict: pass\n- Code: solo@${git(at, 'rev-parse', 'HEAD')}\n`);
  git(at, 'add', '-A');
  git(at, 'commit', '-qm', 'done');
  assert.equal(bash('gh pr create --head feat/saved-filters-1 --title x'), '');
  assert.equal(bash("gh pr create --title '<Dialog> is back' --body '> quoted' --head feat/saved-filters-1 2>&1"), '');
  assert.match(bash('gh pr create --head=feat/saved-filters-2 --title x'), /check.sh says/);
});

test('edits stay in the feature folder or in temporary folders', (t) => {
  // the test's own folder is a temporary one, so the guard gets another idea of where those are; /tmp always counts as one
  const { folder, solo, dir, call } = setup(t, '/var/tmp');
  const env = { TMPDIR: path.join(dir, 'tmp') };
  fs.mkdirSync(env.TMPDIR);
  fs.symlinkSync(solo, path.join(folder, 'link'));
  fs.symlinkSync('/etc/not-there-yet', path.join(folder, 'dangling'));
  const why = (tool, file) => call(tool, { [tool === 'NotebookEdit' ? 'notebook_path' : 'file_path']: file }, { env }).why;
  for (const f of ['solo/src/new/a.ts', 'AGENTS.md']) assert.equal(why('Write', path.join(folder, f)), '', f);
  assert.equal(why('Write', path.join(env.TMPDIR, 'x')), '');
  assert.equal(why('Write', '/tmp/x'), '');
  // the user's checkout stays off limits even when temporary folders would allow it
  for (const f of [path.join(solo, 'README.md'), path.join(folder, 'link/README.md')]) {
    assert.match(why('Write', f), /user's own checkout/, f);
    assert.match(call('Write', { file_path: f }, { env: { TMPDIR: dir } }).why, /user's own checkout/, f);
  }
  for (const f of [path.join(folder, '../other/x'), `${folder}-2/x`, '/etc/hosts', path.join(folder, 'dangling')]) {
    for (const tool of ['Write', 'Edit', 'NotebookEdit']) assert.match(why(tool, f), /outside this feature's folder/, `${tool} ${f}`);
  }
  assert.match(why('Edit', path.join(folder, '.tightloop.json')), /marker file/);
});

test('outside a feature folder it does nothing, and needs no node', (t) => {
  const { solo, call, bash } = setup(t);
  assert.equal(bash('git push --force origin main', { dir: solo }), '');
  const r = call('Bash', { command: 'git push' }, { dir: solo, env: { PATH: '/nowhere' } });
  assert.deepEqual([r.status, r.stdout, r.stderr], [0, '', '']);
});

test('it stays active when the session moved somewhere else, and blocks when it cannot decide', (t) => {
  const { solo, folder, call, bash } = setup(t);
  assert.match(bash('git push origin main', { cwd: solo }), /only its own branches/);
  assert.match(bash('git push origin main', { dir: solo, cwd: path.join(folder, 'solo') }), /only its own branches/);
  assert.equal(call('Bash', {}, { env: { PATH: '/nowhere' } }).status, 2);
  const broken = spawnSync('/bin/sh', [path.join(ROOT, 'hooks/guard.sh')], { cwd: folder, input: 'not json', env: { ...process.env, CLAUDE_PROJECT_DIR: folder } });
  assert.notEqual(broken.status, 0); // onFailure: "block" in hooks.json does the rest
});
