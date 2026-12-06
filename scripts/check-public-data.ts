// Phase 6.7: no public data file is committed unless its licence allows redistribution. Every file under data/public/
// must pass the snapshot integrity check, and every indicator in it must be cleared for publication in the public
// repository by its own metadata (wbBundleCommitViolations). Today no World Bank series is. Part of `npm run check`.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { sourceById, wbBundleCommitViolations } from '../packages/shared/src/public-data';

const root = path.resolve(import.meta.dirname, '..', 'data', 'public');
const files: string[] = [];
const walk = (d: string) => { for (const f of readdirSync(d)) { const p = path.join(d, f); if (statSync(p).isDirectory()) walk(p); else files.push(p); } };
try { walk(root); } catch { /* no data/public directory: nothing committed */ }
let bad = 0;
for (const f of files) {
  const rel = path.relative(path.resolve(root, '..', '..'), f);
  if (f.endsWith('README.md')) continue;
  let v: string[];
  try { v = wbBundleCommitViolations(JSON.parse(readFileSync(f, 'utf8')), sourceById('worldbank.wdi')?.status === 'red' ? 'red' : 'green', (x) => createHash('sha256').update(x).digest('hex')); }
  catch { v = ['not valid JSON']; }
  if (v.length) { bad++; console.error(`${rel}:\n  ${v.slice(0, 10).join('\n  ')}`); }
}
console.log(bad ? `public data: ${bad} file(s) may not be committed` : `public data: ${files.length} committed file(s) carry licence evidence`);
process.exit(bad ? 1 : 0);
