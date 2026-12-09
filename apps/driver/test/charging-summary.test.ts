// C.9.3: measured charging summary display — unknown is "—", currencies never combined, bars scaled to the plot.
import { describe, expect, it } from 'vitest';
import { chargingSummaryView } from '../src/state/liveMapping';

const base = { period: { from: '', to: '', months: 12, timeZone: 'America/Grenada' }, basis: 'Measured: …' };
describe('chargingSummaryView', () => {
  it('shows "—" when the records could not be loaded', () => {
    expect(chargingSummaryView(null).tiles[0]!.value).toBe('—');
  });
  it('lists each currency separately and scales the last six months', () => {
    const v = chargingSummaryView({ ...base, sessions: 4, energyKwh: 80, averageKwhPerSession: 20, averageDurationMinutes: 42, sessionsPerMonth: 0.333,
      spendByCurrency: [{ currency: 'USD', sessions: 1, grossMinor: 1250 }, { currency: 'XCD', sessions: 3, grossMinor: 9000 }],
      monthly: Array.from({ length: 12 }, (_, i) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, sessions: i === 11 ? 4 : 0, energyKwh: i === 11 ? 80 : i === 10 ? 40 : 0, spendByCurrency: [] })) });
    expect(v.tiles.find((t) => t.label === 'SPENT')!.value).toBe('USD 12.50 · XCD 90.00');
    expect(v.bars).toHaveLength(6);
    expect(v.bars.at(-1)).toMatchObject({ label: 'Dec', height: 84, current: true });
    expect(v.bars.at(-2)!.height).toBe(42);
  });
  it('no sessions: average duration is "—", not 0', () => {
    const v = chargingSummaryView({ ...base, sessions: 0, energyKwh: 0, averageKwhPerSession: null, averageDurationMinutes: null, sessionsPerMonth: 0, spendByCurrency: [], monthly: [] });
    expect(v.tiles.find((t) => t.label === 'AVERAGE SESSION')!.value).toBe('—');
  });
});
