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
  const nested = [];
  // a heredoc's body is data, unless a shell reads it; without quotes around its end word, $(…) in it still runs
  const text = line.replace(/\\\n/g, ' ').replace(/([^\n]*?)<<-?\s*(['"]?)(\w+)\2([^\n]*)\n([\s\S]*?)\n?[ \t]*\3(?=\n|$)/g, (_, before, quote, end, after, body) => {
    if (/\b(ba|z)?sh\b[^|;&]*$/.test(before) || /\|\s*(ba|z)?sh\b/.test(after)) nested.push(...commands(body));
    else if (!quote) nested.push(...commands(`: "${body.replace(/"/g, '')}"`));
    return `${before} ${after}`;
  });
  const out = [[]];
  let word = null;
  const end = () => { if (word !== null) out.at(-1).push(word); word = null; };
  const next = () => { end(); out.push([]); };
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

// words that run the command after them, some with options and values of their own
const LEAD = new Set(['command', 'builtin', 'exec', 'env', 'sudo', 'doas', 'nohup', 'time', 'nice', 'timeout', 'gtimeout', 'stdbuf', 'setsid', 'caffeinate', 'xargs', 'then', 'do', 'else', 'elif', 'if', 'while', 'until', '!']);
const WATCHED = new Set(['git', 'gh', 'sh', 'bash', 'zsh', 'eval']);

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
  while (/^\w+=/.test(words[i] ?? '')) i++;
  if (LEAD.has(path.basename(words[i] ?? ''))) i = words.findIndex((w) => WATCHED.has(path.basename(w)));
  if (i < 0) return;
  const name = path.basename(words[i] ?? '');
  let args = words.slice(i + 1);
  if (['sh', 'bash', 'zsh'].includes(name)) {
    const c = args.findIndex((a) => /^-[a-z]*c$/.test(a) || a === '<<<');
    return c < 0 ? undefined : bash(args[c + 1] ?? '');
  }
  if (name === 'eval') return bash(args.join(' '));
  if (name === 'git') {
    while (args[0]?.startsWith('-')) args = args.slice(['-C', '-c', '--git-dir', '--work-tree', '--namespace'].includes(args[0]) ? 2 : 1);
    return args[0] === 'push' ? push(args.slice(1)) : undefined;
  }
  if (name !== 'gh') return;
  const merge = 'only the user merges';
  if (args[0] === 'api') return api(args.slice(1)) ? 'gh api may only read, and answer comments: only the user merges, and branches change through git push' : undefined;
  const at = args.indexOf('pr');
  if (at < 0) return;
  args = args.slice(at + 1).filter((a, n, all) => !['-R', '--repo'].includes(a) && !['-R', '--repo'].includes(all[n - 1]));
  if (args[0] === 'merge') return merge;
  const draft = args.some((a) => a === '--draft' || a === '-d' || a === '--draft=true');
  if (!(['create', 'new'].includes(args[0]) && !draft) && !(args[0] === 'ready' && !args.includes('--undo'))) return;
  // the check is for one phase, so the command has to say which: with --head, or as the argument of `ready`
  const h = args.findIndex((a) => /^(--head(=|$)|-H)/.test(a));
  const head = args[0] === 'ready' ? args.slice(1).find((a) => !a.startsWith('-')) : h < 0 ? '' : args[h].replace(/^(--head|-H)=?/, '') || args[h + 1];
  if (!own(head ?? '')) return `name the branch: gh pr ${args[0]} ${args[0] === 'ready' ? '' : '--head '}${marker.branch}-<phase>`;
  const script = path.join(import.meta.dirname, '../skills/build/scripts/check.sh');
  const r = spawnSync('bash', [script, head.slice(marker.branch.length + 1)], { cwd: feature, encoding: 'utf8', timeout: 50_000 });
  if (r.status !== 0) return `no pull request without a passed check, except with --draft. check.sh says:\n${r.stdout ?? ''}${r.stderr ?? ''}`;
}

/** Does this `gh api` call write anything but an answer to a review? */
function api(args) {
  const m = args.findIndex((a) => /^(-X|--method)/.test(a));
  const method = m < 0 ? '' : (args[m].replace(/^(-X|--method)=?/, '') || args[m + 1] || '').toUpperCase();
  const all = args.join(' ');
  if (args.some((a) => /^\/?graphql$/.test(a))) return /(^|\s)--input|=@|\$/.test(all.replace(/\$\w+\s*:|:\s*\$\w+/g, '')) || (/\bmutation\b/.test(all) && !/resolveReviewThread|addPullRequestReviewThreadReply|addComment\b/.test(all)) || /merge|Ref\b|enqueue/i.test(all.replace(/mergeable\w*|mergeState\w*|mergedAt|merged\b|(base|head)Ref\w*/g, ''));
  const writes = method ? method !== 'GET' : args.some((a) => /^(-f|-F|--field|--raw-field|--input)/.test(a));
  return writes && !args.some((a) => /\/(comments|replies|reactions)(\/\d+)?(\/(replies|reactions))?$/.test(a));
}

const bash = (line) => { for (const words of commands(line)) { const why = check(words); if (why) return why; } };

/** Where a file really is: links are followed as far as the path exists. */
function real(file, depth = 0) {
  try { return fs.realpathSync(file); } catch { /* it doesn't exist yet, or is a link to something that doesn't */ }
  const at = path.join(real(path.dirname(file)), path.basename(file));
  const link = fs.lstatSync(at, { throwIfNoEntry: false })?.isSymbolicLink() && fs.readlinkSync(at);
  if (!link) return at;
  if (depth > 20) throw new Error(`too many links: ${file}`);
  return real(path.resolve(path.dirname(at), link), depth + 1);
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
