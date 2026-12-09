// C.9.1.2: the release gate refuses anything but a completed, successful run of every required job for the exact commit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, requiredFrom } from '../release-checks.mjs';

const REQ = requiredFrom('Job A\nJob B\n');
const row = (n, s, c, t) => [n, s, c, t].join('\t');

test('all required jobs completed successfully: passes', () => {
  assert.deepEqual(evaluate([row('Job A', 'completed', 'success', '2026-12-09T10:00:00Z'), row('Job B', 'completed', 'success', '2026-12-09T10:00:00Z'), row('Other', 'completed', 'failure', '')].join('\n'), REQ), []);
});
test('a missing, pending, cancelled, skipped, neutral or failed required job refuses', () => {
  for (const [s, c, re] of [['in_progress', 'none', /not finished/], ['queued', 'none', /not finished/], ['completed', 'cancelled', /cancelled/], ['completed', 'skipped', /skipped/],
    ['completed', 'neutral', /neutral/], ['completed', 'failure', /failure/], ['completed', 'timed_out', /timed_out/], ['completed', 'action_required', /action_required/]]) {
    const p = evaluate([row('Job A', 'completed', 'success', 't1'), row('Job B', s, c, 't1')].join('\n'), REQ);
    assert.equal(p.length, 1); assert.match(p[0], re);
  }
  assert.match(evaluate(row('Job A', 'completed', 'success', 't1'), REQ)[0], /Job B: no run/);
});
test('the most recent run decides: a later failure is not hidden by an earlier success, and a re-run success counts', () => {
  const t = (h) => `2026-12-09T${h}:00:00Z`;
  assert.match(evaluate([row('Job A', 'completed', 'success', t('09')), row('Job A', 'completed', 'failure', t('10')), row('Job B', 'completed', 'success', t('09'))].join('\n'), REQ)[0], /Job A: failure/);
  assert.deepEqual(evaluate([row('Job A', 'completed', 'failure', t('09')), row('Job A', 'completed', 'success', t('10')), row('Job B', 'completed', 'success', t('09'))].join('\n'), REQ), []);
});
