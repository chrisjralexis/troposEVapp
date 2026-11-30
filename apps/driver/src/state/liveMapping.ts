// Pure mapping helpers for live data (no React Native imports — unit-tested in Node).
import { fromMinor, type VehicleDto } from '@tropos/shared';
import type { SessionListItem } from '@tropos/api-client';

const dateLabel = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'America/Grenada' }) + ', ' + new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Grenada' }) : '—');

export interface LiveHistoryItem {
  id: string; site: string; date: string; vehicle: string; kwh: string; costXcd: number;
  sessionId: string; siteId: string; receiptNumber: string | null; paymentStatus: string | null; state: string;
  /** ISO end (or start) time — for month totals and "last charged". */
  at: string | null;
}


export function historyItem(s: SessionListItem, vehicles: VehicleDto[]): LiveHistoryItem {
  const v = vehicles.find((x) => x.id === s.vehicleId);
  return {
    id: s.receiptNumber ?? s.id, sessionId: s.id, siteId: s.siteId, site: s.siteName, date: dateLabel(s.endedAt ?? s.startedAt ?? s.requestedAt),
    vehicle: v ? `${v.model}` : s.vehiclePlate ?? '—', kwh: s.energyKwh == null ? '—' : s.energyKwh.toFixed(1), costXcd: s.gross ? fromMinor(s.gross) : 0,
    receiptNumber: s.receiptNumber ?? null, paymentStatus: s.paymentStatus ?? null, state: s.state,
    at: s.endedAt ?? s.startedAt ?? s.requestedAt ?? null,
  };
}

/** Billing reasons in the Issue screen become refund requests; the rest become support cases. */
export const ISSUE_ROUTING: ('refund' | 'charger_fault' | 'billing' | 'other')[] = ['refund', 'refund', 'refund', 'refund', 'charger_fault', 'other'];


// ── Privacy screen (live): built from what Core actually holds and applies ─────────────────────
export interface LiveService { name: string; shares: string; state: string; tone: 'success' | 'neutral' | 'brand'; meta: string; action: string }
export interface LiveRetentionRow { name: string; why: string; keep: string }

const SCOPE_LABEL: Record<string, string> = { soc: 'battery level', range: 'range', charge_state: 'charging status', location: 'location', odometer: 'odometer', trips: 'trips' };
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'America/Grenada' }).toUpperCase() : '—');

export function liveServices(privacy: { consents?: { id: string; vehicleId: string; provider: string; scopes: string[]; grantedAt: string | null; revokedAt: string | null }[] } | null,
  vehicles: { id: string; model: string }[]): LiveService[] {
  const consents = (privacy?.consents ?? []).filter((c) => !c.revokedAt);
  const rows: LiveService[] = consents.map((c) => ({
    name: `${vehicles.find((v) => v.id === c.vehicleId)?.model ?? 'Vehicle'} · ${c.provider.startsWith('sim.') ? 'simulated vehicle data' : c.provider}`,
    shares: `Read-only: ${c.scopes.map((s) => SCOPE_LABEL[s] ?? s).join(', ')}. Tropos never sends commands to the vehicle.`,
    state: 'CONNECTED', tone: 'success', meta: `SINCE ${day(c.grantedAt)}`, action: 'Manage',
  }));
  if (!rows.length) rows.push({ name: 'Vehicle data', shares: 'No vehicle is sharing data with Tropos. Vehicles added manually never show a battery level.', state: 'NOT CONNECTED', tone: 'neutral', meta: 'NO CONSENT GIVEN', action: 'Connect' });
  rows.push({ name: 'Payments (beta sandbox)', shares: 'The beta uses a payment simulator: no card details are collected and no real money moves.', state: 'SIMULATED', tone: 'brand', meta: 'NO CARD DATA HELD', action: 'Details' });
  return rows;
}

const RETENTION_LABEL: Record<string, { name: string; why: string }> = {
  payments: { name: 'Payments and receipts', why: 'Accounting and tax records; also your evidence in a dispute. Kept without your identity if you erase your account.' },
  vehicle_telemetry: { name: 'Vehicle telemetry', why: 'Battery, charging status and odometer readings you consented to. Deleted when you withdraw consent.' },
  notifications: { name: 'Notifications', why: 'Your in-app message history.' },
  auth_sessions: { name: 'Sign-in records', why: 'Security: which devices signed in, and when.' },
};

export function liveRetention(privacy: { retention?: { dataClass: string; retainDays: number | null; action: string }[] } | null): LiveRetentionRow[] {
  return (privacy?.retention ?? []).filter((r) => RETENTION_LABEL[r.dataClass]).map((r) => ({
    ...RETENTION_LABEL[r.dataClass]!,
    keep: r.action === 'keep' || r.retainDays == null ? 'KEPT · PERIOD UNDER REVIEW' : `${r.retainDays} DAYS`,
  }));
}

// ── Home / History / Account (live): totals from the person's own completed sessions ─────────────
const ymLocal = (d: Date) => d.toLocaleDateString('en-CA', { year: 'numeric', month: '2-digit', timeZone: 'America/Grenada' });

export function monthSummary(history: LiveHistoryItem[], now: Date): { label: string; kwh: string; spendXcd: number; sessions: string } {
  const ym = ymLocal(now);
  const mine = history.filter((h) => h.state === 'completed' && h.at && ymLocal(new Date(h.at)) === ym);
  return {
    label: now.toLocaleDateString('en-GB', { month: 'long', timeZone: 'America/Grenada' }).toUpperCase(),
    kwh: mine.reduce((a, h) => a + (Number(h.kwh) || 0), 0).toFixed(0),
    spendXcd: mine.reduce((a, h) => a + h.costXcd, 0),
    sessions: String(mine.length),
  };
}

export function lastChargedLine(history: LiveHistoryItem[], now: Date): string {
  const last = history.filter((h) => h.state === 'completed' && h.at).sort((a, b) => Date.parse(b.at!) - Date.parse(a.at!))[0];
  if (!last) return 'No charging sessions yet';
  const days = Math.floor((now.getTime() - Date.parse(last.at!)) / 86_400_000);
  return `Last charged ${days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`} · ${last.site}`;
}

export function initialsOf(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '—';
}
