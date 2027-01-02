#!/usr/bin/env node
// Stands in for `gh pr list|edit|view` in the tests: pull requests are a JSON list in $FAKE_GH.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const file = process.env.FAKE_GH;
const all = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
if (typeof all === 'string') { // an error message instead of a list
  console.error(all);
  process.exit(1);
}
const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i < 0 ? undefined : args[i + 1]; };
const repo = path.basename(execFileSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8' }).trim(), '.git');
const mine = all.filter((p) => p.repo === repo);

if (args[0] === 'pr' && args[1] === 'list') {
  const state = (flag('--state') ?? 'open').toUpperCase();
  const found = mine.filter((p) => p.headRefName === flag('--head') && (state === 'ALL' || p.state === state) && (!flag('--base') || (p.baseRefName ?? 'main') === flag('--base')));
  const jq = flag('--jq');
  const text = JSON.stringify(found);
  process.stdout.write(jq ? execFileSync('jq', ['-r', jq], { input: text, encoding: 'utf8' }) : text);
} else if (args[0] === 'pr' && args[1] === 'edit') {
  mine.find((p) => String(p.number) === args[2]).baseRefName = flag('--base');
  fs.writeFileSync(file, JSON.stringify(all));
} else if (args[0] === 'pr' && args[1] === 'create') {
  const head = flag('--head') ?? execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim();
  const from = flag('--body-file');
  const body = from ? fs.readFileSync(from === '-' ? 0 : from, 'utf8') : flag('--body');
  const number = mine.length + 1;
  const pr = { repo, number, title: flag('--title'), body, headRefName: head, baseRefName: flag('--base') ?? 'main', state: 'OPEN', createdAt: new Date().toISOString().replace(/\.\d+/, ''), url: `https://github.invalid/${repo}/pull/${number}` };
  fs.writeFileSync(file, JSON.stringify([...all, pr]));
  console.log(pr.url);
} else {
  console.error(`fake gh: ${args.join(' ')}`);
  process.exit(1);
}
