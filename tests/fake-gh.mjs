#!/usr/bin/env node
// Stands in for `gh pr list|edit|view` in the tests: pull requests are a JSON list in $FAKE_GH.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const file = process.env.FAKE_GH;
const all = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i < 0 ? undefined : args[i + 1]; };
const repo = path.basename(execFileSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8' }).trim(), '.git');
const mine = all.filter((p) => p.repo === repo);

if (args[0] === 'pr' && args[1] === 'list') {
  const state = (flag('--state') ?? 'open').toUpperCase();
  const found = mine.filter((p) => p.headRefName === flag('--head') && (state === 'ALL' || p.state === state));
  const jq = flag('--jq');
  const text = JSON.stringify(found);
  process.stdout.write(jq ? execFileSync('jq', ['-r', jq], { input: text, encoding: 'utf8' }) : text);
} else if (args[0] === 'pr' && args[1] === 'edit') {
  mine.find((p) => String(p.number) === args[2]).baseRefName = flag('--base');
  fs.writeFileSync(file, JSON.stringify(all));
} else {
  console.error(`fake gh: ${args.join(' ')}`);
  process.exit(1);
}
