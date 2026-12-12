// C.9.6 §18.1: the owner prerequisite check gives precise, safe guidance and never changes anything.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkNode, explainGitFailure, parseVersion, runPreflight } from '../preflight.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('Node 22 is the baseline: older is refused, newer warns', () => {
  assert.deepEqual(parseVersion('v22.11.3'), [22, 11, 3]);
  assert.equal(checkNode('v20.18.0').level, 'fail');
  assert.match(checkNode('v18.0.0').fix, /Node\.js 22/);
  assert.equal(checkNode('v22.0.0').level, 'ok');
  assert.equal(checkNode('v24.1.0').level, 'warn');
});

test('macOS Git failures are explained without accepting any licence on the owner\'s behalf', () => {
  const lic = explainGitFailure('You have not agreed to the Xcode license agreements.', 'darwin');
  assert.equal(lic.level, 'fail');
  assert.match(lic.fix, /sudo xcodebuild -license/);
  assert.match(lic.fix, /never accepts licences for you/);
  assert.match(explainGitFailure('xcrun: error: invalid active developer path (/Library/Developer/CommandLineTools)', 'darwin').fix, /xcode-select --install/);
  assert.match(explainGitFailure('not found', 'linux').fix, /git-scm\.com/);
});

test('the full check runs on this checkout, flags a wrong expected revision, and refuses a production profile', async () => {
  const ok = await runPreflight({ root, env: { TROPOS_ENV: 'development' } });
  assert.ok(ok.some((r) => r.section === 'Repository' && /Tropos repository/.test(r.title)));
  assert.ok(ok.some((r) => r.section === 'Dependencies'));
  const wrong = await runPreflight({ root, expect: '0000000000000000000000000000000000000000', env: {} });
  assert.ok(wrong.some((r) => r.level === 'fail' && /expected revision/.test(r.title)));
  const prod = await runPreflight({ root, env: { TROPOS_ENV: 'production' } });
  assert.ok(prod.some((r) => r.section === 'Safety' && r.level === 'fail'));
  const leaky = await runPreflight({ root, env: { DATABASE_URL: 'postgres://example.invalid/x' } });
  const s = leaky.find((r) => r.section === 'Safety' && /external-service/.test(r.title));
  assert.equal(s.level, 'warn');
  assert.ok(!JSON.stringify(leaky).includes('example.invalid/x'), 'values are never printed, only names');
});

test('a folder that is not the repository is refused with the fix', async () => {
  const r = await runPreflight({ root: path.join(root, 'docs'), env: {} });
  assert.ok(r.some((x) => x.level === 'fail' && /not the Tropos repository root/.test(x.title)));
});
