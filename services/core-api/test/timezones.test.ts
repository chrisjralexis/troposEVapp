// Phase 6.4 §6: local periods, not UTC periods. Grenada (UTC−4) stays the default; a UTC−5 organisation
// (America/Jamaica) checks that the organisation's own zone is used.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness } from './helpers';
import { allocateReceipt } from '../src/services/payments';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const receipt = (tenant: string, at: string) => h.deps.db.sys((q) => allocateReceipt(q, tenant, new Date(at)));

describe('receipt numbering follows the organisation\'s local year', () => {
  it('Grenada: 23:30 on 31 December is still that year, although it is already 1 January in UTC', async () => {
    expect(await receipt('ten_reap', '2027-01-01T03:30:00Z')).toMatch(/^R-REAP-2026-/);   // 31 Dec 23:30 AST
    expect(await receipt('ten_reap', '2027-01-01T04:30:00Z')).toMatch(/^R-REAP-2027-000001$/); // 1 Jan 00:30 AST: a new sequence
  });
  it('an organisation in another zone uses its own year boundary', async () => {
    await h.deps.db.sys((q) => q.query(`UPDATE tenants SET timezone='America/Jamaica' WHERE id='ten_green'`));
    expect(await receipt('ten_green', '2027-01-01T04:30:00Z')).toMatch(/^R-GREEN-2026-/);  // 23:30 in Jamaica (UTC−5)
    expect(await receipt('ten_green', '2027-01-01T05:30:00Z')).toMatch(/^R-GREEN-2027-/);
  });
});

describe('Transition deadlines use the jurisdiction\'s local date', () => {
  it('21:00 on 31 December in Grenada is still 31 December for "overdue" checks', async () => {
    const { jurisdictionToday } = await import('../src/modules/transition');
    expect(await jurisdictionToday(h.deps.db, 'GD', new Date('2027-01-01T01:00:00Z'))).toBe('2026-12-31');
    expect(await jurisdictionToday(h.deps.db, 'GD', new Date('2027-01-01T04:30:00Z'))).toBe('2027-01-01');
    expect(await jurisdictionToday(h.deps.db, 'ZZ', new Date('2027-01-01T01:00:00Z'))).toBe('2026-12-31'); // unknown → Grenada default
  });
});
