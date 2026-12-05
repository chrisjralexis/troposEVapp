// Phase 6.4 §6: console periods are local (Grenada, UTC-4), not UTC.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consolePeriods, lastLocalDays, localDayOf } from '../src/model/periods';
import { revenueByDay, todayTotals, type OperatorSession } from '../src/model/sessions';

test('just before local midnight: still the local day, month, quarter and year', () => {
  // 23:30 on 31 Dec 2026 in Grenada = 03:30 on 1 Jan 2027 UTC
  const p = consolePeriods(new Date('2027-01-01T03:30:00Z'));
  assert.deepEqual(p, { today: '2026-12-31', monthStart: '2026-12-01', quarterStart: '2026-10-01', yearStart: '2026-01-01', previousYearStart: '2025-01-01', timeZone: 'America/Grenada' });
  // month-end: 21:00 on 31 March local is 1 April UTC
  assert.equal(consolePeriods(new Date('2027-04-01T01:00:00Z')).monthStart, '2027-03-01');
  assert.equal(consolePeriods(new Date('2027-04-01T01:00:00Z')).quarterStart, '2027-01-01');
  // just after local midnight
  assert.equal(consolePeriods(new Date('2027-01-01T04:30:00Z')).yearStart, '2027-01-01');
  // another territory's zone
  assert.equal(consolePeriods(new Date('2027-01-01T04:30:00Z'), 'America/Jamaica').today, '2026-12-31');
});

test('local days step correctly across month and year ends', () => {
  assert.deepEqual(lastLocalDays(3, new Date('2027-01-01T03:30:00Z')), ['2026-12-29', '2026-12-30', '2026-12-31']);
  assert.deepEqual(lastLocalDays(2, new Date('2028-03-01T12:00:00Z')), ['2028-02-29', '2028-03-01']);
  assert.equal(localDayOf('2027-01-01T03:30:00Z'), '2026-12-31');
  assert.equal(localDayOf(null), '');
});

const s = (endedAt: string, minor: number): OperatorSession => ({ id: endedAt, state: 'completed', endedAt, energyKwh: 10, gross: { amountMinor: minor, currency: 'XCD' } } as unknown as OperatorSession);

test('a session ending at 22:00 local counts for that local day, not the next UTC day', () => {
  const now = new Date('2026-12-06T02:30:00Z'); // 22:30 on 5 Dec local
  const late = s('2026-12-06T02:00:00Z', 5000);  // 22:00 on 5 Dec local
  const t = todayTotals([late], now);
  assert.equal(t.count, 1);
  const r = revenueByDay([late, s('2026-12-04T12:00:00Z', 1000)], 'XCD', 2, now);
  assert.deepEqual(r.keys, ['2026-12-04', '2026-12-05']);
  assert.deepEqual(r.values, [10, 50]);
});
