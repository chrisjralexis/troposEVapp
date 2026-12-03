// Session view model for the operator console (Phase 6.1 §10), extracted from live.ts with typed inputs so it can be
// tested without a browser. Money is never added across currencies; missing amounts are never zero in totals.
import { dayHm, dur, sumMoney, type MoneyLike } from './format';

/** The fields of an operator session (GET /v1/sessions?scope=tenant) that the console uses. */
export interface OperatorSession {
  id: string; state: string; siteId: string; receiptNumber?: string | null; vehiclePlate?: string | null;
  paymentMethod?: string | null; paymentStatus?: string | null; chargerOcppId: string; connectorNo: number;
  requestedAt?: string | null; startedAt: string | null; endedAt: string | null; energyKwh: number | null; gross: MoneyLike | null;
}

export const ACTIVE_STATES = ['requested', 'authorising', 'handshake', 'charging', 'suspended', 'finishing'] as const;
export const isActive = (x: Pick<OperatorSession, 'state'>) => (ACTIVE_STATES as readonly string[]).includes(x.state);

export type PaymentLabel = 'IN PROGRESS' | 'FAILED' | 'INVOICED' | 'PAID' | string;
/** What the operator sees in the payment column. A completed session whose payment is not captured shows the
 *  payment status itself (for example AUTHORISED while a card outcome is unconfirmed), never PAID. */
export function paymentLabel(x: Pick<OperatorSession, 'state' | 'paymentMethod' | 'paymentStatus'>): PaymentLabel {
  if (x.state !== 'completed') return x.state === 'failed' ? 'FAILED' : 'IN PROGRESS';
  if (x.paymentMethod === 'fleet_account') return 'INVOICED';
  if (x.paymentStatus === 'captured') return 'PAID';
  return (x.paymentStatus ?? '—').toUpperCase();
}
export const paymentTone = (l: PaymentLabel): 'ok' | 'bad' | 'neutral' => (l === 'PAID' || l === 'INVOICED' ? 'ok' : l === 'FAILED' ? 'bad' : 'neutral');

export interface SessionRow { id: string; driver: string; charger: string; start: string; dur: string; kwh: string; cost: string; currency: string | null; payment: PaymentLabel; tone: 'ok' | 'bad' | 'neutral' }
/** One row of the sessions table. The cost carries its own currency (sites may bill in different currencies). */
export function sessionRow(x: OperatorSession, money: (major: number, dp?: number) => string, now = Date.now()): SessionRow {
  const payment = paymentLabel(x);
  return {
    id: x.receiptNumber ?? x.id.slice(0, 14),
    driver: x.vehiclePlate ?? (x.paymentMethod === 'fleet_account' ? 'Fleet account' : 'Driver (private)'),
    charger: `${x.chargerOcppId} · ${x.connectorNo}`,
    start: dayHm(x.startedAt ?? x.requestedAt ?? null), dur: dur(x.startedAt, x.endedAt, now),
    kwh: x.energyKwh == null ? '—' : x.energyKwh.toFixed(1),
    cost: x.gross ? money(x.gross.amountMinor / 100, 2) : '—', currency: x.gross?.currency ?? null,
    payment, tone: paymentTone(payment),
  };
}

/** UTC calendar day of an ISO instant (the console's existing day boundary). */
const dayOf = (iso: string | null | undefined) => (iso ?? '').slice(0, 10);

/** Today's completed sessions: energy, count and revenue (revenue per currency; null total if currencies differ). */
export function todayTotals(sessions: OperatorSession[], now = new Date()) {
  const key = now.toISOString().slice(0, 10);
  const today = sessions.filter((x) => x.state === 'completed' && dayOf(x.endedAt) === key);
  return { count: today.length, energyKwh: today.reduce((a, x) => a + (x.energyKwh ?? 0), 0), revenue: sumMoney(today.map((x) => x.gross)) };
}

/** Daily completed-session revenue over the last `days` days, for ONE currency (the console's). Sessions in
 *  another currency are counted in `otherCurrency` and never converted or added. */
export function revenueByDay(sessions: OperatorSession[], currency: string, days = 14, now = new Date()) {
  const keys = Array.from({ length: days }, (_, i) => new Date(now.getTime() - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10));
  const done = sessions.filter((x) => x.state === 'completed');
  const otherCurrency = done.filter((x) => x.gross && x.gross.currency !== currency && keys.includes(dayOf(x.endedAt))).length;
  const values = keys.map((k) => done.filter((x) => dayOf(x.endedAt) === k && x.gross?.currency === currency).reduce((a, x) => a + x.gross!.amountMinor / 100, 0));
  return { keys, values, otherCurrency };
}

export function sessionCounts(sessions: OperatorSession[]) {
  const active = sessions.filter(isActive);
  return { active: active.length, activeSites: new Set(active.map((x) => x.siteId)).size, completed: sessions.filter((x) => x.state === 'completed').length };
}
