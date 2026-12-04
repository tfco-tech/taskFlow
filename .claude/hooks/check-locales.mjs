// PostToolUse (Edit|Write|MultiEdit): after a change to nextjs_space/messages/*.json,
// check that en/ru/ua parse and have the same keys.
import { readFileSync } from 'node:fs';
import path from 'node:path';

let input = {};
try {
  input = JSON.parse(readFileSync(0, 'utf8').replace(/^\uFEFF/, '') || '{}');
} catch {
  process.exit(0);
}
const filePath = String(input.tool_input?.file_path ?? '').replace(/\\/g, '/');
if (!/nextjs_space\/messages\/[^/]+\.json$/.test(filePath)) process.exit(0);

const dir = path.join(process.env.CLAUDE_PROJECT_DIR || process.cwd(), 'nextjs_space', 'messages');
const locales = ['en', 'ru', 'ua'];

function flatten(obj, prefix = '', out = new Map()) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out);
    else out.set(key, v);
  }
  return out;
}

const problems = [];
const maps = {};
for (const l of locales) {
  try {
    maps[l] = flatten(JSON.parse(readFileSync(path.join(dir, `${l}.json`), 'utf8')));
  } catch (e) {
    problems.push(`${l}.json does not parse: ${e.message}`);
  }
}

if (!problems.length) {
  const all = new Set(locales.flatMap((l) => [...maps[l].keys()]));
  for (const l of locales) {
    const missing = [...all].filter((k) => !maps[l].has(k));
    if (missing.length) {
      const shown = missing.slice(0, 20).join(', ');
      problems.push(`${l}.json is missing ${missing.length} key(s): ${shown}${missing.length > 20 ? ', …' : ''}`);
    }
    const empty = [...maps[l]].filter(([, v]) => v === '').map(([k]) => k);
    if (empty.length) problems.push(`${l}.json has empty value(s): ${empty.slice(0, 20).join(', ')}`);
  }
}

if (problems.length) {
  process.stderr.write(`Locale check failed (messages/en|ru|ua.json must match):\n- ${problems.join('\n- ')}\n`);
  process.exit(2);
}
