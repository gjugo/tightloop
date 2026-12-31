// Blocks what an unwatched build must never do. A safety net that reads text, not a security boundary: a script can get
// around it. Called by guard.sh with the feature folder; the tool call is JSON on stdin.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const feature = fs.realpathSync(process.argv[2]);
const marker = JSON.parse(fs.readFileSync(path.join(feature, '.tightloop.json'), 'utf8'));
const own = (b) => b.startsWith(`${marker.branch}-`) && /^[1-9]\d*$/.test(b.slice(marker.branch.length + 1));

const SHELL = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh']);

/** The simple commands of a shell text, as word lists, without quotes and redirects. $(…), `…` and ( ) hold commands too. */
export const commands = (text) => parse(text.replace(/\\\n/g, ' '), 0, '').found;

function parse(text, start, until) {
  const out = [[]], nested = [];
  let heredocs = [], word = null, quote = '', target = false, i = start; // target: the next word is a redirect's
  const end = () => {
    if (word !== null && !target) out.at(-1).push(word);
    if (word !== null) target = false;
    word = null;
  };
  const inner = (from) => {
    // in (( )) a << is arithmetic, not a heredoc; it is rare enough to refuse
    if (text[from] === '(' && text.slice(from).split('))')[0].includes('<<')) nested.push(['<<']);
    const r = parse(text, from, ')');
    nested.push(...r.found);
    return r.at;
  };
  for (; i < text.length; i++) {
    const c = text[i];
    if (quote === "$'" && c === '\\') {
      const [all, hex, octal, one = ''] = text.slice(i).match(/^\\(?:[xuU]([\da-fA-F]{1,8})|([0-7]{1,3})|([^]))/) ?? [c];
      word += hex || octal ? String.fromCharCode(parseInt(hex ?? octal, hex ? 16 : 8)) : { n: '\n', r: '\r', t: '\t' }[one] ?? one;
      i += all.length - 1;
    } else if (quote === "'" || quote === "$'") {
      if (c === "'") quote = '';
      else word += c;
    } else if (c === '\\') {
      word = (word ?? '') + (text[++i] ?? '');
    } else if (c === '$' && text[i + 1] === '(') {
      i = inner(i + 2);
      word = `${word ?? ''}$(…)`;
    } else if (c === '`') {
      const to = text.indexOf('`', i + 1);
      nested.push(...commands(text.slice(i + 1, to < 0 ? undefined : to)));
      word = `${word ?? ''}$(…)`;
      i = to < 0 ? text.length : to;
    } else if (c === '$' && /[\w{@*#?!$-]/.test(text[i + 1] ?? '')) {
      word = `${word ?? ''}$…`; // the shell fills it in, so its value isn't known here
    } else if (quote) {
      if (c === quote) quote = '';
      else word += c;
    } else if (text.startsWith("$'", i)) { // unlike in '…', a \' in it doesn't end it
      quote = "$'";
      word ??= '';
      i++;
    } else if (c === "'" || c === '"') {
      quote = c;
      word ??= '';
    } else if (c === '#' && word === null) {
      while (i + 1 < text.length && text[i + 1] !== '\n') i++;
    } else if (text.startsWith('<<<', i)) {
      end();
      out.at(-1).push('<<<');
      i += 2;
    } else if (text.startsWith('<<', i)) {
      const [all, dash, q, quoted, tag = quoted] = text.slice(i).match(/^<<(-?)[ \t]*(?:(['"])([\w.-]+)\2|\\?([\w.-]+))(?=[\s;&|<>)]|$)/) ?? ['<<'];
      if (tag) heredocs.push({ dash, literal: Boolean(q) || all.includes('\\'), tag, by: out.length - 1 });
      else nested.push(['<<']);
      end();
      i += all.length - 1;
    } else if (c === '<' || c === '>') {
      if (/^(\d+|\w+\})$/.test(word ?? '')) word = null; // the 2 of 2>, the {fd} of {fd}>
      end();
      while (/[<>&|]/.test(text[i + 1] ?? '')) i++;
      target = true;
    } else if (c === '\n') {
      end();
      for (const h of heredocs) i = body(text, i + 1, h, out, nested, until);
      heredocs = [];
      out.push([]);
    } else if (/\s/.test(c)) {
      end();
    } else if (c === '(') {
      end();
      target = false;
      i = inner(i + 1);
      out.push([]);
    } else if (c === ')' && until) {
      break;
    } else if (separates(c, word)) {
      end();
      out.push([]);
    } else {
      word = (word ?? '') + c;
    }
  }
  end();
  return { found: [...out, ...nested].filter((w) => w.length), at: i };
}

/** Skips a heredoc's body and returns its last position. It is data, unless a shell on its line reads it or it has no end. */
function body(text, from, { dash, literal, tag, by }, out, nested, until) {
  const lines = text.slice(from).split('\n');
  const bare = (l) => (dash ? l.replace(/^\t+/, '') : l);
  // inside $( ), Bash also takes a last line like EOF)
  const n = lines.findIndex((l) => bare(l) === tag || (until && bare(l).startsWith(tag + until)));
  const inside = (n < 0 ? lines : lines.slice(0, n)).join('\n');
  if (n < 0 || out.slice(by).some((words) => words.some((w) => SHELL.has(path.basename(w))))) nested.push(...commands(inside));
  else if (!literal) nested.push(...commands(`: "${inside.replace(/"/g, '')}"`)); // $(…) in it still runs
  if (n < 0) return text.length;
  const end = from + lines.slice(0, n + 1).join('\n').length;
  return bare(lines[n]) === tag ? end : end - bare(lines[n]).length + tag.length - 1;
}

/** Does this unquoted character end a command? Not a brace inside a word. */
function separates(c, word) {
  if (c === '{' || c === '}') return word === null;
  return c === ';' || c === '|' || c === '&' || c === ')';
}

// words that run the command after them, some with options and values of their own
const LEAD = new Set(['command', 'builtin', 'exec', 'env', 'sudo', 'doas', 'nohup', 'time', 'nice', 'timeout', 'gtimeout', 'stdbuf', 'setsid', 'caffeinate', 'xargs', 'then', 'do', 'else', 'elif', 'if', 'while', 'until', '!']);
const WATCHED = new Set(['git', 'gh', 'eval', ...SHELL]);

function push(args) {
  const refs = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (['-o', '--push-option', '--receive-pack', '--exec', '--repo'].includes(a)) i++;
    else if (a === '--force' || /^-[a-zA-Z]*f/.test(a)) return 'git push --force can overwrite commits you have not seen. Use stack.sh push, or --force-with-lease';
    else if (['--all', '--branches', '--mirror', '--tags', '--delete', '--prune'].includes(a) || /^-[a-zA-Z]*d/.test(a)) return `git push ${a} touches more than this feature's branches`;
    else if (!a.startsWith('-')) refs.push(a);
  }
  if (refs.length < 2) return `name the branch: git push origin ${marker.branch}-<phase>`;
  for (const ref of refs.slice(1)) {
    if (ref.startsWith('+')) return 'a + in git push is a --force';
    const to = ref.split(':').at(-1).replace(/^refs\/heads\//, '');
    if (ref.startsWith(':') || !own(to)) return `this feature may push only its own branches, ${marker.branch}-<phase>, and not '${ref}'`;
  }
}

function check(words) {
  if (words[0] === '<<') return 'write a heredoc with one plain end word, and no << in arithmetic, so that this check can read it';
  if (words.some((w) => /^GIT_CONFIG\w*=/.test(w))) return 'no git configuration through the environment: it can hide what a command does';
  if (words[0] === '<<<') words = [...words.slice(2), ...words.slice(0, 2)];
  let i = 0;
  while (/^\w+=/.test(words[i] ?? '')) i++;
  // after such a word, anything that could be the command is looked at
  const at = LEAD.has(path.basename(words[i] ?? '')) ? words.keys() : [i];
  for (const n of at) {
    const why = WATCHED.has(path.basename(words[n] ?? '')) && command(path.basename(words[n]), words.slice(n + 1));
    if (why) return why;
  }
}

function command(name, all) {
  if (name === 'eval') return bash(all.join(' '));
  if (name !== 'git' && name !== 'gh') {
    const c = all.findIndex((a) => /^-[a-z]*c[a-z]*$/i.test(a) || a === '<<<');
    // options can stand in between, some with a value, so every word is read as if it were the command
    return c < 0 ? undefined : all.slice(c + 1).map(bash).find(Boolean);
  }
  const args = all.filter((a, n) => a !== '<<<' && all[n - 1] !== '<<<');
  if (name === 'gh') return gh(args);
  if (args.some((a) => /^--config-env(=|$)|^(alias|include|includeif)\./i.test(a))) return 'no git aliases or included configuration here: they hide what a command does';
  const [verb, ...rest] = afterOptions(args, ['-C', '-c', '--git-dir', '--work-tree', '--namespace']);
  return verb === 'push' ? push(rest) : undefined;
}

const afterOptions = (args, withValue) => {
  let i = 0;
  while (args[i]?.startsWith('-')) i += withValue.includes(args[i]) ? 2 : 1;
  return args.slice(i);
};

// The options of the gh commands that matter, as short:long. A command with any other option is refused, because its words
// could then mean something else than they seem to.
const OPTIONS = {
  api: { value: 'X:method f:raw-field F:field H:header q:jq t:template p:preview input cache hostname', flag: 'i:include paginate slurp silent verbose' },
  create: { value: 'R:repo a:assignee B:base b:body F:body-file H:head l:label m:milestone p:project T:template r:reviewer t:title recover', flag: 'd:draft e:editor f:fill w:web fill-first fill-verbose no-maintainer-edit dry-run' },
  ready: { value: 'R:repo', flag: 'undo' },
};

/** The words of a gh command: { get(long name) → all its values, rest }, or null when one isn't known. */
function read({ value, flag }, args) {
  const names = (list) => new Map(list.split(' ').flatMap((o) => { const [short, long = short] = o.split(':'); return [[`--${long}`, long], ...(long === short ? [] : [[`-${short}`, long]])]; }));
  const values = names(value), flags = names(flag);
  const found = [], rest = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith('-') || a === '-') { rest.push(a); continue; }
    if (flags.has(a)) { found.push([flags.get(a), true]); continue; }
    const [, name, attached] = a.match(/^(--[^=]+)(?:=([^]*))?$/) ?? a.match(/^(-[a-zA-Z])(?:=?([^]+))?$/) ?? [];
    if (!values.has(name)) return null;
    found.push([values.get(name), attached ?? args[++i] ?? '']);
  }
  return { get: (name) => found.filter(([n]) => n === name).map(([, v]) => v), rest };
}

function gh(args) {
  const [topic, ...more] = afterOptions(args, ['-R', '--repo']);
  if (topic === 'api') return api(more);
  if (topic === 'alias' && /^(set|import)$/.test(more[0])) return 'no gh aliases here: they hide what a command does';
  if (topic !== 'pr') return;
  let [verb, ...rest] = afterOptions(more, ['-R', '--repo']);
  if (verb === 'new') verb = 'create';
  if (verb === 'merge') return 'only the user merges';
  if (verb !== 'create' && verb !== 'ready') return;
  const o = read(OPTIONS[verb], rest);
  if (!o) return `write gh pr ${verb} with its usual options, each on its own, so that this check can read it`;
  if (o.get(verb === 'create' ? 'draft' : 'undo').length) return;
  // the check is for one phase, so the command has to say which: with --head, or as the argument of `ready`
  const heads = verb === 'create' ? o.get('head') : o.rest;
  if (heads.length !== 1 || !own(heads[0])) return `name the branch: gh pr ${verb} ${verb === 'create' ? '--head ' : ''}${marker.branch}-<phase>`;
  const script = path.join(import.meta.dirname, '../skills/build/scripts/check.sh');
  const r = spawnSync('bash', [script, heads[0].slice(marker.branch.length + 1)], { cwd: feature, encoding: 'utf8', timeout: 50_000 });
  if (r.status !== 0) return `no pull request without a passed check, except with --draft. check.sh says:\n${r.stdout ?? ''}${r.stderr ?? ''}`;
}

/** `gh api` may read, and add a comment to an issue or pull request. */
function api(args) {
  const no = 'gh api may only read, and add comments: only the user merges, and branches change through git push';
  const o = read(OPTIONS.api, args);
  if (!o || o.rest.length > 1) return no;
  const [endpoint = ''] = o.rest;
  const fields = [...o.get('field'), ...o.get('raw-field')];
  const methods = o.get('method').map((m) => m.toUpperCase());
  if (/^\/?graphql$/.test(endpoint)) {
    const queries = fields.filter((f) => f.startsWith('query=')).map((f) => f.slice(6).trim());
    const reads = queries.length === 1 && /^(query\b|\{)/.test(queries[0]) && !/\bmutation\b|\$[(…]/.test(queries[0]) && !o.get('input').length;
    return reads ? undefined : no;
  }
  if (methods.length ? methods.every((m) => m === 'GET') : !fields.length && !o.get('input').length) return;
  const comments = /^\/?repos\/[\w.{}-]+\/[\w.{}-]+\/(issues\/\d+\/comments|pulls\/\d+\/comments(\/\d+\/replies)?)$/;
  return methods.every((m) => m === 'POST') && comments.test(endpoint) ? undefined : no;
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
