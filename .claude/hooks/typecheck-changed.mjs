// Stop: if TypeScript files in nextjs_space changed (vs HEAD, plus untracked), run tsc
// and report errors only in those files, so the known errors elsewhere do not block.
import { readFileSync } from 'node:fs';
import { execSync, spawnSync } from 'node:child_process';
import path from 'node:path';

let input = {};
try {
  input = JSON.parse(readFileSync(0, 'utf8').replace(/^\uFEFF/, '') || '{}');
} catch {
  process.exit(0);
}
if (input.stop_hook_active) process.exit(0); // already continued once because of this hook

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const app = path.join(root, 'nextjs_space');

let changed;
try {
  const out = execSync('git status --porcelain --untracked-files=all -- nextjs_space', { cwd: root, encoding: 'utf8' });
  changed = out
    .split('\n')
    .filter((l) => l && !l.startsWith(' D') && !l.startsWith('D '))
    .map((l) => l.slice(3).replace(/^"|"$/g, '').split(' -> ').pop())
    .filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith('.d.ts'))
    .map((f) => f.replace(/^nextjs_space\//, ''));
} catch {
  process.exit(0);
}
if (!changed.length) process.exit(0);

const tsc = spawnSync('npx', ['tsc', '--noEmit', '-p', '.'], { cwd: app, encoding: 'utf8', shell: true, timeout: 180000 });
const lines = `${tsc.stdout}${tsc.stderr}`.split('\n');
const wanted = new Set(changed.map((f) => f.replace(/\\/g, '/')));
const errors = lines.filter((l) => {
  const m = l.match(/^(.+?)\(\d+,\d+\): error TS/);
  return m && wanted.has(m[1].replace(/\\/g, '/'));
});

if (errors.length) {
  process.stderr.write(`TypeScript errors in files changed this session (cd nextjs_space && npx tsc --noEmit -p .):\n${errors.join('\n')}\n`);
  process.exit(2);
}
