import { describe, expect, it } from 'vitest';
import type { VehicleDto } from '@tropos/shared';
import { historyItem, ISSUE_ROUTING } from '../src/state/useLiveDriver';

const kona = { id: 'veh_kona', model: 'Kona Electric', plate: 'G 4182' } as unknown as VehicleDto;

describe('live history mapping', () => {
  it('uses the receipt number and the priced gross from Tropos Core', () => {
    const h = historyItem({ id: 'ses_1', siteId: 'reap-grand-anse', siteName: 'REAP Charge · Grand Anse', state: 'completed', vehicleId: 'veh_kona', requestedAt: '2026-11-29T12:00:00Z',
      startedAt: '2026-11-29T12:01:00Z', endedAt: '2026-11-29T12:40:00Z', energyKwh: 21.437, gross: { amountMinor: 3966, currency: 'XCD' }, receiptNumber: 'R-REAP-2026-000201', paymentStatus: 'captured', simulated: true }, [kona]);
    expect(h).toMatchObject({ id: 'R-REAP-2026-000201', sessionId: 'ses_1', vehicle: 'Kona Electric', kwh: '21.4', costXcd: 39.66, paymentStatus: 'captured' });
  });
  it('shows unknown energy as — and never invents a cost', () => {
    const h = historyItem({ id: 'ses_2', siteId: 's', siteName: 'S', state: 'failed', vehicleId: null, requestedAt: '2026-11-29T12:00:00Z', endedAt: null, energyKwh: null, gross: null, simulated: true }, []);
    expect(h.kwh).toBe('—');
    expect(h.costXcd).toBe(0);
    expect(h.id).toBe('ses_2');
  });
});

describe('issue routing', () => {
  it('routes billing reasons to refund requests and faults to the operator as cases', () => {
    expect(ISSUE_ROUTING.slice(0, 4)).toEqual(['refund', 'refund', 'refund', 'refund']);
    expect(ISSUE_ROUTING[4]).toBe('charger_fault');
    expect(ISSUE_ROUTING[5]).toBe('other');
  });
});
