// Blocks what an unwatched build must never do. A safety net that reads text, not a security boundary: a script can get
// around it. Called by guard.sh with the feature folder; the tool call is JSON on stdin.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const feature = fs.realpathSync(process.argv[2]);
const marker = JSON.parse(fs.readFileSync(path.join(feature, '.tightloop.json'), 'utf8'));
const own = (b) => b.startsWith(`${marker.branch}-`) && /^[1-9]\d*$/.test(b.slice(marker.branch.length + 1));

/** The simple commands of a shell line, as word lists. Quotes are removed; $(…), `…` and ( ) start a new command. */
export function commands(line) {
  const text = line.replace(/\\\n/g, ' ').replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\n|$)/g, '$3'); // heredoc bodies are data
  const out = [[]];
  let word = null;
  const end = () => { if (word !== null) out.at(-1).push(word); word = null; };
  const next = () => { end(); out.push([]); };
  const nested = [];
  for (let i = 0, quote = ''; i < text.length; i++) {
    const c = text[i];
    if (quote === "'") { if (c === "'") quote = ''; else word += c; continue; }
    if (c === '\\') { word = (word ?? '') + (text[++i] ?? ''); continue; }
    if ((c === '$' && text[i + 1] === '(') || c === '`') { // read what is inside as commands of its own
      const from = i + (c === '`' ? 1 : 2);
      let to = from;
      for (let depth = 1; to < text.length; to++) {
        if (c === '`' ? text[to] === '`' : (depth += text[to] === '(' ? 1 : text[to] === ')' ? -1 : 0) === 0) break;
      }
      nested.push(...commands(text.slice(from, to)));
      word = `${word ?? ''}$(…)`;
      i = to;
    } else if (quote) { if (c === quote) quote = ''; else word += c; } else if (c === "'" || c === '"') { quote = c; word ??= ''; } else if (c === '#' && word === null) { while (i + 1 < text.length && text[i + 1] !== '\n') i++; } else if (/[;&|\n(){}]/.test(c) && !(c === '&' && /[<>]/.test(text[i - 1] ?? '')) && !(/[{}]/.test(c) && word !== null)) next();
    else if (/\s/.test(c)) end();
    else word = (word ?? '') + c;
  }
  end();
  return [...out, ...nested].filter((w) => w.length);
}

const LEAD = new Set(['command', 'exec', 'env', 'sudo', 'nohup', 'time', 'nice', 'then', 'do', 'else', 'if', 'while', 'until', '!', 'xargs', 'builtin']);

function push(args) {
  const refs = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (['-o', '--push-option', '--receive-pack', '--exec', '--repo'].includes(a)) i++;
    else if (a === '--force' || /^-[a-zA-Z]*f/.test(a)) return 'git push --force can overwrite commits you have not seen. Use stack.sh push, or --force-with-lease';
    else if (['--all', '--branches', '--mirror', '--tags', '--delete', '--prune'].includes(a) || /^-[a-zA-Z]*d/.test(a)) return `git push ${a} touches more than this feature's branches`;
    else if (!a.startsWith('-') && !/^\d*[<>]/.test(a)) refs.push(a);
  }
  if (refs.length < 2) return `name the branch: git push origin ${marker.branch}-<phase>`;
  for (const ref of refs.slice(1)) {
    if (ref.startsWith('+')) return 'a + in git push is a --force';
    const to = ref.split(':').at(-1).replace(/^refs\/heads\//, '');
    if (ref.startsWith(':') || !own(to)) return `this feature may push only its own branches, ${marker.branch}-<phase>, and not '${ref}'`;
  }
}

function check(words) {
  let i = 0;
  while (i < words.length && (/^\w+=/.test(words[i]) || LEAD.has(words[i]) || (i && /^-/.test(words[i])))) i++;
  const name = path.basename(words[i] ?? '');
  let args = words.slice(i + 1);
  if (['sh', 'bash', 'zsh'].includes(name)) {
    const c = args.findIndex((a) => /^-[a-z]*c$/.test(a));
    return c < 0 ? undefined : bash(args[c + 1] ?? '');
  }
  if (name === 'eval') return bash(args.join(' '));
  if (name === 'git') {
    while (args[0]?.startsWith('-')) args = args.slice(['-C', '-c', '--git-dir', '--work-tree', '--namespace'].includes(args[0]) ? 2 : 1);
    return args[0] === 'push' ? push(args.slice(1)) : undefined;
  }
  if (name !== 'gh') return;
  const merge = 'only the user merges';
  if (args[0] === 'api') return args.some((a) => /\/merges?\b|mergePullRequest|enablePullRequestAutoMerge|enqueuePullRequest/.test(a)) ? merge : undefined;
  const at = args.indexOf('pr');
  if (at < 0) return;
  args = args.slice(at + 1).filter((a, n, all) => !['-R', '--repo'].includes(a) && !['-R', '--repo'].includes(all[n - 1]));
  if (args[0] === 'merge') return merge;
  const draft = args.some((a) => a === '--draft' || a === '-d' || a === '--draft=true');
  if (!(['create', 'new'].includes(args[0]) && !draft) && !(args[0] === 'ready' && !args.includes('--undo'))) return;
  const h = args.findIndex((a) => /^(--head|-H)(=|$)/.test(a));
  const head = h < 0 ? '' : (args[h].split('=')[1] ?? args[h + 1] ?? '');
  const phase = own(head) ? [head.slice(marker.branch.length + 1)] : [];
  const script = path.join(import.meta.dirname, '../skills/build/scripts/check.sh');
  const r = spawnSync('bash', [script, ...phase], { cwd: feature, encoding: 'utf8', timeout: 50_000 });
  if (r.status !== 0) return `no pull request without a passed check, except with --draft. check.sh says:\n${r.stdout ?? ''}${r.stderr ?? ''}`;
}

const bash = (line) => { for (const words of commands(line)) { const why = check(words); if (why) return why; } };

/** Where a file really is: links are followed as far as the path exists. */
function real(file) {
  try { return fs.realpathSync(file); } catch { return path.join(real(path.dirname(file)), path.basename(file)); }
}

function edit(file, cwd) {
  const at = real(path.resolve(cwd, file));
  const inside = (dir) => at.startsWith(dir + path.sep);
  if (inside(feature)) return at === path.join(feature, '.tightloop.json') ? 'the marker file belongs to worktree.sh' : undefined;
  if (marker.repos.some((r) => inside(real(r.source)))) return `${at} is in the user's own checkout; work in this feature's folder, ${feature}`;
  if (!['/tmp', os.tmpdir()].map(real).some(inside)) return `${at} is outside this feature's folder, ${feature}`;
}

const call = JSON.parse(fs.readFileSync(0, 'utf8'));
const input = call.tool_input ?? {};
const file = input.file_path ?? input.notebook_path;
const why = file ? edit(file, call.cwd ?? feature) : bash(input.command ?? '');
if (why) {
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `tightloop: ${why}` } }));
}
