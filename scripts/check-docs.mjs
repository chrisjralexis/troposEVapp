// Documentation check (Phase 6.3 §10): every relative link in the repository's Markdown points to a file or
// folder that exists, and every `npm run` command in the handbook and READMEs names a real script. External links (http, mailto) and pure #anchors are not checked.
// Run: node scripts/check-docs.mjs   (part of npm run check)
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';

const root = resolve(new URL('..', import.meta.url).pathname);
const SKIP = new Set(['node_modules', '.git', 'dist', 'dist-demo', 'dist-live', 'playwright-report', 'test-results', '.expo']);
const files = [];
(function walk(d) {
  for (const n of readdirSync(d)) {
    if (SKIP.has(n)) continue;
    const p = join(d, n); const s = statSync(p);
    if (s.isDirectory()) walk(p); else if (n.endsWith('.md')) files.push(p);
  }
})(root);
const broken = [];
for (const f of files) {
  const text = readFileSync(f, 'utf8').replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  for (const m of text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const href = m[1];
    if (/^(https?:|mailto:|#|data:)/.test(href)) continue;
    const path = decodeURIComponent(href.split('#')[0]);
    if (!path) continue;
    if (!existsSync(resolve(dirname(f), path))) broken.push(`${relative(root, f)} → ${href}`);
  }
}
// Every `npm run <script>` quoted in the handbook and the root README must exist: in the root package.json, or in
// the workspace named with -w. Commands in documentation must be real.
const pkg = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const rootScripts = pkg('package.json').scripts;
const ws = new Map();
for (const dir of ['apps', 'packages', 'services']) for (const n of readdirSync(join(root, dir))) {
  try { const j = pkg(`${dir}/${n}/package.json`); ws.set(j.name, j.scripts ?? {}); } catch { /* not a workspace */ }
}
const cmdFiles = files.filter((f) => /docs\/handbook\/|\/README\.md$/.test(relative(root, f).replace(/\\/g, '/')) && !relative(root, f).startsWith('apps/operations/docs'));
for (const f of cmdFiles) {
  // `npm run <script> [-w <workspace>]` or `npm run -w <workspace> <script>`
  for (const m of readFileSync(f, 'utf8').matchAll(/npm run (?:-w\s+([@\w/.-]+)\s+([\w:.-]+)|([\w:.-]+)(?:\s+-w\s+([@\w/.-]+))?)/g)) {
    const script = m[2] ?? m[3], w = m[1] ?? m[4];
    const scripts = w ? ws.get(w) : rootScripts;
    if (!scripts) broken.push(`${relative(root, f)} → npm run ${script} -w ${w} (no such workspace)`);
    else if (!scripts[script]) broken.push(`${relative(root, f)} → npm run ${script}${w ? ` -w ${w}` : ''} (no such script)`);
  }
}
if (broken.length) { console.error(`${broken.length} documentation problem(s) (broken links or npm scripts that do not exist):\n  ${broken.join('\n  ')}`); process.exit(1); }
console.log(`docs: ${files.length} Markdown files, all relative links resolve; npm commands in ${cmdFiles.length} handbook/README files exist`);
