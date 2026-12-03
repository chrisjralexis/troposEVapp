// Documentation check (Phase 6.3 §10): every relative link in the repository's Markdown points to a file or
// folder that exists. External links (http, mailto) and pure #anchors are not checked.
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
if (broken.length) { console.error(`${broken.length} broken relative link(s) in Markdown:\n  ${broken.join('\n  ')}`); process.exit(1); }
console.log(`docs: ${files.length} Markdown files, all relative links resolve`);
