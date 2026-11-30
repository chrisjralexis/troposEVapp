// Pure mapping helpers for live data (no React Native imports — unit-tested in Node).
import { fromMinor, type VehicleDto } from '@tropos/shared';
import type { SessionListItem } from '@tropos/api-client';

const dateLabel = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'America/Grenada' }) + ', ' + new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Grenada' }) : '—');

export interface LiveHistoryItem {
  id: string; site: string; date: string; vehicle: string; kwh: string; costXcd: number;
  sessionId: string; siteId: string; receiptNumber: string | null; paymentStatus: string | null; state: string;
}


export function historyItem(s: SessionListItem, vehicles: VehicleDto[]): LiveHistoryItem {
  const v = vehicles.find((x) => x.id === s.vehicleId);
  return {
    id: s.receiptNumber ?? s.id, sessionId: s.id, siteId: s.siteId, site: s.siteName, date: dateLabel(s.endedAt ?? s.startedAt ?? s.requestedAt),
    vehicle: v ? `${v.model}` : s.vehiclePlate ?? '—', kwh: s.energyKwh == null ? '—' : s.energyKwh.toFixed(1), costXcd: s.gross ? fromMinor(s.gross) : 0,
    receiptNumber: s.receiptNumber ?? null, paymentStatus: s.paymentStatus ?? null, state: s.state,
  };
}

/** Billing reasons in the Issue screen become refund requests; the rest become support cases. */
export const ISSUE_ROUTING: ('refund' | 'charger_fault' | 'billing' | 'other')[] = ['refund', 'refund', 'refund', 'refund', 'charger_fault', 'other'];

