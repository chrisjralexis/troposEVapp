// Fails if tracked files contain likely secrets. Deterministic, no network.
// Complements (does not replace) GitHub secret scanning / push protection.
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const PATTERNS = [
  [/-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/, 'private key'],
  [/AKIA[0-9A-Z]{16}/, 'AWS access key'],
  [/\bsk_live_[0-9a-zA-Z]{16,}/, 'Stripe live key'],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}/, 'GitHub token'],
  [/\bxox[abpr]-[A-Za-z0-9-]{10,}/, 'Slack token'],
  [/eyJhbGciOi[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/, 'JWT'],
  [/postgres(ql)?:\/\/[^:\s'"]+:(?!devpass|password|postgres|tropos|\$\{)[^@\s'"]{6,}@(?!localhost|127\.0\.0\.1)/, 'database URL with credentials'],
];
const SKIP = /(^|\/)(package-lock\.json|.*\.b64|.*\.png|.*\.woff2|.*\.min\.js)$|^design\/|design-reference\//;
const files = execSync('git ls-files', { encoding: 'utf8' }).split('\n').filter((f) => f && !SKIP.test(f));
const hits = [];
for (const f of files) {
  let text; try { text = readFileSync(f, 'utf8'); } catch { continue; }
  if (text.length > 2_000_000) continue;
  for (const [re, what] of PATTERNS) if (re.test(text)) hits.push(`${f}: possible ${what}`);
}
if (hits.length) { console.error(hits.join('\n')); process.exit(1); }
console.log(`secret scan: ${files.length} tracked files clean`);
