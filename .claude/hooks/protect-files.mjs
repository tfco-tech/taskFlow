// PreToolUse (Edit|Write|MultiEdit): block edits to secrets, lock files and generated data.
import { readFileSync } from 'node:fs';

let input = {};
try {
  input = JSON.parse(readFileSync(0, 'utf8').replace(/^\uFEFF/, '') || '{}');
} catch {
  process.exit(0);
}
const filePath = String(input.tool_input?.file_path ?? '').replace(/\\/g, '/');
if (!filePath) process.exit(0);

const name = filePath.split('/').pop();
const rules = [
  [/^\.env(\..+)?$/.test(name) && !name.endsWith('.example'), 'env files hold secrets; edit .env.example instead or ask the user'],
  [name === 'package-lock.json', 'change dependencies with `npm install --legacy-peer-deps <pkg>` in nextjs_space, not by editing the lock file'],
  [name.endsWith('.tsbuildinfo'), 'TypeScript build cache, generated'],
  [/(^|\/)\.pgdata\//.test(filePath), 'local PostgreSQL data directory'],
  [/(^|\/)node_modules\//.test(filePath), 'installed dependencies'],
  [/(^|\/)\.next\//.test(filePath), 'Next.js build output'],
];

const hit = rules.find(([match]) => match);
if (hit) {
  process.stderr.write(`Blocked edit to ${filePath}: ${hit[1]}.\n`);
  process.exit(2);
}
