// C.9.3 / C.9.4.6: charging summary display — unknown is "—", currencies never combined, bars scaled to the plot,
// sandbox sessions never tagged MEASURED, missing readings and prices explained rather than shown as zero.
import { describe, expect, it } from 'vitest';
import type { ChargingSummary } from '@tropos/api-client';
import { chargingSummaryView } from '../src/state/liveMapping';

const base: ChargingSummary = { period: { from: '', to: '', months: 12, timeZone: 'America/Grenada' }, basis: 'Measured: …',
  sessions: 0, sessionsWithEnergy: 0, sessionsMissingEnergy: 0, unpricedSessions: 0, simulatedSessions: 0, provenance: null,
  energyKwh: null, averageKwhPerSession: null, averageDurationMinutes: null, sessionsPerMonth: 0, spendByCurrency: [], monthly: [] };
const month = (i: number, kwh: number | null, extra: object = {}) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, partial: i === 11, sessions: kwh ? 1 : 0, energyKwh: kwh, sessionsMissingEnergy: 0, spendByCurrency: [], ...extra });

describe('chargingSummaryView', () => {
  it('shows "—" when the records could not be loaded', () => {
    const v = chargingSummaryView(null);
    expect(v.tiles[0]!.value).toBe('—');
    expect(v.tag).toBeNull();
  });
  it('lists each currency separately and scales the last six months', () => {
    const v = chargingSummaryView({ ...base, sessions: 4, sessionsWithEnergy: 4, provenance: 'measured', energyKwh: 80, averageKwhPerSession: 20, averageDurationMinutes: 42, sessionsPerMonth: 0.333,
      spendByCurrency: [{ currency: 'USD', sessions: 1, pricedSessions: 1, grossMinor: 1250, refundedMinor: 0 }, { currency: 'XCD', sessions: 3, pricedSessions: 3, grossMinor: 9000, refundedMinor: 500 }],
      monthly: Array.from({ length: 12 }, (_, i) => month(i, i === 11 ? 80 : i === 10 ? 40 : 0)) });
    expect(v.tag).toBe('MEASURED');
    expect(v.tiles.find((t) => t.label === 'SPENT')!.value).toBe('USD 12.50 · XCD 90.00');
    expect(v.tiles.find((t) => t.label === 'SPENT')!.note).toBe('Before refunds. Refunded: XCD 5.00');
    expect(v.bars).toHaveLength(6);
    expect(v.bars.at(-1)).toMatchObject({ label: 'Dec', height: 84, current: true, partial: true });
    expect(v.bars.at(-2)!.height).toBe(42);
    expect(v.quality).toContain('This month is still in progress.');
  });
  it('no sessions: average duration is "—", not 0', () => {
    const v = chargingSummaryView({ ...base });
    expect(v.tiles.find((t) => t.label === 'AVERAGE SESSION')!.value).toBe('—');
  });
  it('sandbox sessions are tagged SIMULATED, never MEASURED; missing readings and prices are explained, not zero', () => {
    const v = chargingSummaryView({ ...base, sessions: 3, sessionsWithEnergy: 2, sessionsMissingEnergy: 1, unpricedSessions: 1, simulatedSessions: 3, provenance: 'simulated',
      energyKwh: 40, averageKwhPerSession: 20, sessionsPerMonth: 0.25,
      spendByCurrency: [{ currency: 'XCD', sessions: 2, pricedSessions: 2, grossMinor: 3000, refundedMinor: 0 }],
      monthly: Array.from({ length: 12 }, (_, i) => month(i, i === 9 ? null : i === 11 ? 40 : 0, i === 9 ? { sessions: 1, sessionsMissingEnergy: 1 } : {})) });
    expect(v.tag).toBe('SIMULATED');
    expect(v.tiles.find((t) => t.label === 'ENERGY DELIVERED')!.note).toBe('20.0 kWh per metered session');
    expect(v.bars.find((b) => b.label === 'Oct')).toMatchObject({ kwh: null, height: 0 }); // unknown month is not a zero bar
    expect(v.quality.join(' ')).toMatch(/sandbox charging network/);
    expect(v.quality.join(' ')).toMatch(/1 session had no meter reading/);
    expect(v.quality.join(' ')).toMatch(/1 session had no recorded price/);
  });
  it('sessions with no meter readings at all: energy is "—", not 0 kWh', () => {
    const v = chargingSummaryView({ ...base, sessions: 2, sessionsMissingEnergy: 2, provenance: 'mixed', simulatedSessions: 1, sessionsPerMonth: 0.2 });
    expect(v.tiles.find((t) => t.label === 'ENERGY DELIVERED')).toMatchObject({ value: '—', note: 'No meter readings recorded yet' });
    expect(v.tag).toBe('MIXED');
    expect(v.tiles.find((t) => t.label === 'SPENT')!.value).toBe('—');
  });
});
