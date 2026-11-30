// Live-mode domain hook: everything the Driver reads from or writes to Tropos Core.
// Account and vehicles, wallet and top-ups, charging history with receipts, the
// charging journey (start → poll → stop → priced receipt), and support / refund
// requests. Demo mode never calls this; it keeps the design's bundled fixtures.
import { useCallback, useEffect, useRef, useState } from 'react';
import { fromMinor, type VehicleDto } from '@tropos/shared';
import type { LedgerEntry, SessionListItem } from '@tropos/api-client';
import { api, describeError, fetchSites, IS_LIVE, pickConnector, signInSandbox, TroposApiError, type LiveSession } from '../data/live';
import { replaceSites, siteById, type Site } from '../data/sites';

export interface LiveHistoryItem {
  id: string; site: string; date: string; vehicle: string; kwh: string; costXcd: number;
  sessionId: string; siteId: string; receiptNumber: string | null; paymentStatus: string | null; state: string;
}

const dateLabel = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'America/Grenada' }) + ', ' + new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Grenada' }) : '—');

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

export function useLiveDriver() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sitesV, setSitesV] = useState(0);
  const [balanceMinor, setBalanceMinor] = useState<number | null>(null);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [history, setHistory] = useState<LiveHistoryItem[]>([]);
  const [vehicles, setVehicles] = useState<VehicleDto[]>([]);
  const [cases, setCases] = useState<any[]>([]);
  const [session, setSession] = useState<LiveSession | null>(null);
  const [declined, setDeclined] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const vehiclesRef = useRef<VehicleDto[]>([]);

  const stopPolling = useCallback(() => { if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; } }, []);

  const refresh = useCallback(async () => {
    const [w, h, c, v] = await Promise.all([api.wallet(), api.sessions('mine'), api.myCases().catch(() => ({ data: [] })), api.vehicles('mine')]);
    vehiclesRef.current = v.data;
    setVehicles(v.data);
    setBalanceMinor(w.balance.amountMinor);
    setLedger(w.ledger);
    setHistory(h.data.filter((s) => s.state === 'completed' || s.state === 'failed').map((s) => historyItem(s, v.data)));
    setCases(c.data);
  }, []);

  useEffect(() => {
    if (!IS_LIVE) return;
    let cancelled = false;
    (async () => {
      try {
        await signInSandbox();
        const sites = await fetchSites();
        if (cancelled) return;
        setSitesV(replaceSites(sites));
        await refresh();
        if (!cancelled) setReady(true);
      } catch (e) {
        if (!cancelled) setError(`Live data unavailable — showing bundled demo registry. ${describeError(e)}`);
      }
    })();
    return () => { cancelled = true; stopPolling(); };
  }, [refresh, stopPolling]);

  /** Re-read the registry so a tariff published in Operations shows up here. */
  const refreshSites = useCallback(async () => {
    try { setSitesV(replaceSites(await fetchSites())); } catch (e) { setError(describeError(e)); }
  }, []);

  const activeVehicle = (ix: number) => vehiclesRef.current[ix] ?? vehiclesRef.current[0] ?? null;

  const start = useCallback(async (siteId: string, vehicleIx: number): Promise<boolean> => {
    const site: Site = siteById(siteId);
    const veh = activeVehicle(vehicleIx);
    const connectorNo = pickConnector(site, veh?.inlet ?? 'CCS2');
    if (!connectorNo) { setError(`No ${veh?.inlet ?? 'compatible'} connector is free at ${site.name} right now.`); return false; }
    try {
      const s = await api.startSession({ siteId: site.id, connectorNo, ...(veh ? { vehicleId: veh.id } : {}) });
      if (s.state === 'failed') { setError(`The charger did not start: ${s.failureReason ?? 'unknown reason'}`); return false; }
      setSession(s);
      stopPolling();
      pollRef.current = setInterval(() => {
        api.session(s.id).then((x) => {
          setSession(x);
          if (x.state === 'failed' || x.state === 'completed') stopPolling();
        }).catch((e) => setError(describeError(e)));
      }, 1500);
      return true;
    } catch (e) {
      if (e instanceof TroposApiError && /payment_declined|insufficient/.test(e.message)) { setDeclined(true); return false; }
      setError(describeError(e));
      return false;
    }
  }, [stopPolling]);

  const stop = useCallback(async (): Promise<boolean> => {
    if (!session) return false;
    stopPolling();
    try {
      let s = await api.stopSession(session.id);
      // Finalisation (pricing, receipt) completes server-side; wait briefly for it.
      for (let i = 0; i < 6 && s.state !== 'completed' && s.state !== 'failed'; i++) {
        await new Promise((r) => setTimeout(r, 700));
        s = await api.session(session.id);
      }
      setSession(s);
      await refresh();
      return true;
    } catch (e) { setError(describeError(e)); return false; }
  }, [session, stopPolling, refresh]);

  const topup = useCallback(async (amountXcd: number): Promise<boolean> => {
    try { await api.topup(Math.round(amountXcd * 100)); await refresh(); return true; }
    catch (e) { setError(describeError(e)); return false; }
  }, [refresh]);

  /** Report an issue about a session. Billing reasons request a refund of the paid amount. */
  const reportIssue = useCallback(async (reasonIx: number, reasonLabel: string, note: string, target: { sessionId: string; siteId: string; costXcd: number } | null): Promise<string | null> => {
    const route = ISSUE_ROUTING[reasonIx] ?? 'other';
    const description = note.trim().length >= 5 ? `${reasonLabel}. ${note.trim()}` : reasonLabel;
    try {
      let id: string;
      if (route === 'refund' && target && target.costXcd > 0) {
        id = (await api.refundRequest(target.sessionId, { amountMinor: Math.round(target.costXcd * 100), reason: description })).id;
      } else {
        id = (await api.reportIssue({ category: route === 'refund' ? 'billing' : route, ...(target ? { sessionId: target.sessionId, siteId: target.siteId } : {}), description })).id;
      }
      await refresh();
      return id;
    } catch (e) { setError(describeError(e)); return null; }
  }, [refresh]);

  return {
    ready, error, dismissError: () => setError(null), sitesV, refreshSites,
    balanceXcd: balanceMinor == null ? null : balanceMinor / 100, ledger, history, vehicles, cases,
    session, setSession, declined, closeDeclined: () => setDeclined(false),
    start, stop, topup, reportIssue, refresh,
  };
}

export type LiveDriver = ReturnType<typeof useLiveDriver>;
