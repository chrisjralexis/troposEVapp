// The secret and personal-data scanner fails on planted findings and never prints the matched values.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SCANNER = new URL('../check-secrets.mjs', import.meta.url).pathname;
function repo(files) {
  const d = mkdtempSync(join(tmpdir(), 'scan-'));
  execFileSync('git', ['init', '-q'], { cwd: d });
  for (const [p, c] of Object.entries(files)) { mkdirSync(join(d, p, '..'), { recursive: true }); writeFileSync(join(d, p), c); }
  execFileSync('git', ['add', '-A'], { cwd: d });
  return d;
}
const run = (cwd) => spawnSync('node', [SCANNER], { cwd, encoding: 'utf8' });
// Built at run time so this test file itself contains no scannable value.
const AWS = 'AKIA' + 'ABCDEFGHIJKLMNOP';
const MAIL = 'minister' + '@' + 'gov.gd';
const PHONE = '+1 473 ' + '440 1234';

test('credentials and real contact details fail the scan, design files included, without printing them', () => {
  const r = run(repo({ 'src/a.ts': `const k = '${AWS}';\n`, 'design/x.dc.html': `<p>${MAIL}</p>\n<p>${PHONE}</p>\n` }));
  assert.equal(r.status, 1);
  const out = r.stdout + r.stderr;
  assert.match(out, /src\/a\.ts:1 aws-access-key/);
  assert.match(out, /design\/x\.dc\.html:1 email-real-domain/);
  assert.match(out, /design\/x\.dc\.html:2 phone-caribbean/);
  for (const v of [AWS, MAIL, PHONE, 'gov.gd', '440 1234']) assert.ok(!out.includes(v), `value leaked: ${v}`);
});

test('reserved domains, fictitious numbers and skipped binaries pass; skips are reported', () => {
  const r = run(repo({ 'a.md': 'ops@example.invalid, +1 473 555 0199, +1 473 000 0001\n', 'img.png': 'AKIA' + 'ABCDEFGHIJKLMNOP' }));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /1 skipped \(1 binary file\)/);
});
