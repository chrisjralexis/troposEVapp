// Phase 6.3 §8: no design samples in live mode; organisation switching never shows the previous organisation's data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LatestOnly, liveScreen, statusAfterFailure } from '../src/model/live-state';

test('live mode never falls back to design samples', () => {
  assert.equal(liveScreen('live', false, 'offline'), 'unavailable');
  assert.equal(liveScreen('live', false, 'loading'), 'connecting');
  assert.equal(liveScreen('live', false, undefined), 'connecting');
  assert.equal(liveScreen('live', true, 'offline'), 'live'); // a refresh failed: keep the data already loaded for this organisation
  assert.equal(liveScreen('demo', false, 'offline'), 'demo-samples');
});

test('only the latest load for a role may apply its answer', () => {
  const g = new LatestOnly();
  const orgA = g.start('operator');
  const orgB = g.start('operator');
  assert.equal(orgA(), false); // the slow answer for the previous organisation is dropped
  assert.equal(orgB(), true);
  const other = g.start('fleet');
  assert.equal(other(), true);
  assert.equal(orgB(), true); // keys are independent
});

test('Phase 6.4: a failed refresh is stale, not live; a 401/403 clears data and shows no figures', () => {
  assert.equal(statusAfterFailure(false, true), 'stale');
  assert.equal(statusAfterFailure(false, false), 'offline');
  assert.equal(statusAfterFailure(true, true), 'unauthorised');
  assert.equal(liveScreen('live', true, 'unauthorised'), 'unauthorised');   // even if data were still held
  assert.equal(liveScreen('live', true, 'stale'), 'live');                  // shown, but labelled stale and actions blocked
  assert.equal(liveScreen('live', false, 'refreshing'), 'connecting');
});
