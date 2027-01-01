// Throwaway repos with a bare origin, a feature plan, and a stand-in for `gh`.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const script = (p) => path.join(ROOT, 'skills', p);
export const WORKTREE = script('worktree/scripts/worktree.sh');
export const STACK = script('build/scripts/stack.sh');
export const CHECK = script('build/scripts/check.sh');
export const ID = '2026-12-31-saved-filters';

export const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
export const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
export const has = (...p) => fs.existsSync(path.join(...p));

/** A temporary world: env for the scripts, a git shortcut, and run() that never throws. */
export function world(t, base = os.tmpdir()) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(base, 'tightloop-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const bin = path.join(dir, 'bin');
  // not a copy: without .mjs in its name, Node 20 doesn't take it for a module
  write(path.join(bin, 'gh'), `#!/bin/sh\nexec node '${path.join(ROOT, 'tests/fake-gh.mjs')}' "$@"\n`);
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  const env = {
    ...process.env, PATH: `${bin}:${process.env.PATH}`, TIGHTLOOP_STATE: path.join(dir, 'state'), FAKE_GH: path.join(dir, 'gh.json'),
    GIT_CONFIG_GLOBAL: path.join(dir, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1', DBS: path.join(dir, 'dbs'),
  };
  write(env.GIT_CONFIG_GLOBAL, '[user]\nname = Test\nemail = test@example.invalid\n[init]\ndefaultBranch = main\n[advice]\ndetachedHead = false\n');
  fs.mkdirSync(env.DBS);
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const run = (cwd, cmd, ...args) => {
    const r = spawnSync(cmd, args, { cwd, env, encoding: 'utf8' });
    return { code: r.status, out: r.stdout.trim(), err: r.stderr.trim(), all: r.stdout + r.stderr };
  };
  const repo = (name, files = {}) => {
    const at = path.join(dir, name);
    fs.mkdirSync(at);
    git(at, 'init', '-q');
    for (const [f, text] of Object.entries({ 'README.md': `# ${name}\n`, 'CHANGELOG.md': '# Changelog\n\n## 2026-12-01: Start\n\nThe first version.\n', '.gitignore': '.env*\nnode_modules/\n', ...files })) write(path.join(at, f), text);
    git(at, 'add', '-A');
    git(at, 'commit', '-qm', 'start');
    git(dir, 'init', '-q', '--bare', `${name}.git`);
    git(at, 'remote', 'add', 'origin', path.join(dir, `${name}.git`));
    git(at, 'push', '-q', '-u', 'origin', 'main');
    git(at, 'remote', 'set-head', 'origin', 'main');
    return at;
  };
  const prs = () => (fs.existsSync(env.FAKE_GH) ? JSON.parse(fs.readFileSync(env.FAKE_GH, 'utf8')) : []);
  const setPrs = (list) => fs.writeFileSync(env.FAKE_GH, JSON.stringify(list));
  return { dir, env, git, run, repo, prs, setPrs };
}

export const PLAN = `---
id: ${ID}
type: feature
status: approved
size: L
---
# Saved filters

### Summary
Users can save filters.

### Acceptance criteria
- AC1 [api] A saved filter is returned
- AC2 [ui] A shared filter opens

### Phases

#### Phase 1: Save
Depends on: none
Covers: AC1
- [ ] T1 Endpoint | repo: api | needs: - | files: src/ | model: opus

#### Phase 2: Share
Depends on: Phase 1
Covers: AC2
- [ ] T2 Endpoint | repo: api | needs: - | files: src/ | model: opus
- [ ] T3 Dialog | repo: ui | needs: T2 | files: src/ | model: opus

### Decisions
ADRs: none, nothing in the architecture changes
`;

export const plan = (id = ID, text = PLAN) => text.replaceAll(ID, id);
