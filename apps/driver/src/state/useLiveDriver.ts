// Live-mode domain hook: everything the Driver reads from or writes to Tropos Core.
// Account and vehicles, wallet and top-ups, charging history with receipts, the
// charging journey (start → poll → stop → priced receipt), and support / refund
// requests. Demo mode never calls this; it keeps the design's bundled fixtures.
import { useCallback, useEffect, useRef, useState } from 'react';
import { fromMinor, type VehicleDto } from '@tropos/shared';
import type { LedgerEntry, SessionListItem } from '@tropos/api-client';
import { api, API_URL, describeError, fetchSites, IS_LIVE, pickConnector, TroposApiError, type LiveSession } from '../data/live';
import { oidcSignIn, signInSandbox, signOut as authSignOut } from '../data/auth';
import { deliverFile } from '../data/files';
import { registerForPush } from '../data/device';
import { replaceSites, siteById, type Site } from '../data/sites';
import { CHARGING_SITES } from '@tropos/shared/fixtures';
import { loadSiteCache, saveSiteCache, toCachedSites } from '../data/siteCache';

export { historyItem, ISSUE_ROUTING, type LiveHistoryItem } from './liveMapping';
import { historyItem, ISSUE_ROUTING, type LiveHistoryItem } from './liveMapping';

export function useLiveDriver() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sitesV, setSitesV] = useState(0);
  // When the registry on screen is an offline copy: when it was saved (null = registry is current).
  const [sitesCachedAt, setSitesCachedAt] = useState<string | null>(null);
  // Live mode could not load any registry: the bundled reference list is on screen with status unknown.
  const [sitesUnavailable, setSitesUnavailable] = useState(false);
  const [balanceMinor, setBalanceMinor] = useState<number | null>(null);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [history, setHistory] = useState<LiveHistoryItem[]>([]);
  const [vehicles, setVehicles] = useState<VehicleDto[]>([]);
  const [cases, setCases] = useState<any[]>([]);
  const [session, setSession] = useState<LiveSession | null>(null);
  const [declined, setDeclined] = useState(false);
  const [auth, setAuth] = useState<'checking' | 'signed-in' | 'sign-in-required'>(IS_LIVE ? 'checking' : 'signed-in');
  const [recovered, setRecovered] = useState(false);
  const [notifications, setNotifications] = useState<{ id: string; kind: string; title: string; body: string; createdAt: string; readAt: string | null; refType: string | null; refId: string | null }[]>([]);
  const [privacy, setPrivacy] = useState<any>(null);
  const [me, setMe] = useState<{ displayName: string; email: string } | null>(null);
  // Subsystems offered by this deployment (GET /v1/capabilities). null = unknown (offline): the server still enforces.
  const [capabilities, setCapabilities] = useState<Record<string, { mode: string; label: string }> | null>(null);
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
    const [n, pv, m] = await Promise.all([api.request('GET', '/v1/notifications').catch(() => ({ data: [] })), api.request('GET', '/v1/me/privacy').catch(() => null), api.me().catch(() => null)]);
    if (m) setMe({ displayName: m.user.displayName, email: m.user.email });
    setNotifications(n.data);
    setPrivacy(pv);
  }, []);

  /** Resume polling a session that is still in progress (app restarted mid-charge, connection lost). */
  const pollSession = useCallback((id: string) => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(() => {
      api.session(id).then((x) => {
        setSession(x);
        if (x.state === 'failed' || x.state === 'completed') { if (pollRef.current) clearInterval(pollRef.current); pollRef.current = null; void refresh(); }
      }).catch((e) => setError(describeError(e)));
    }, 1500);
  }, [refresh]);
  const recover = useCallback(async () => {
    const list = await api.sessions('mine');
    const active = list.data.find((x) => ['requested', 'authorising', 'handshake', 'charging', 'suspended', 'finishing'].includes(x.state));
    if (!active) return false;
    setSession(await api.session(active.id));
    setRecovered(true);
    pollSession(active.id);
    return true;
  }, [pollSession]);

  // Current registry from Tropos; on failure the offline copy (status unknown, age shown), else the
  // bundled reference list marked unknown. The error is rethrown so the caller reports it.
  const loadSites = useCallback(async () => {
    try {
      const sites = await fetchSites();
      setSitesV(replaceSites(sites)); setSitesCachedAt(null); setSitesUnavailable(false);
      saveSiteCache(sites).catch(() => { /* cache is a convenience */ });
    } catch (e) {
      const c = await loadSiteCache();
      if (c) { setSitesV(replaceSites(toCachedSites(c.sites, c.savedAt))); setSitesCachedAt(c.savedAt); }
      else { setSitesV(replaceSites(toCachedSites(CHARGING_SITES, null))); setSitesUnavailable(true); }
      throw e;
    }
  }, []);

  const load = useCallback(async () => {
    await loadSites();
    await refresh();
    await recover();
    setReady(true);
    registerForPush().catch(() => { /* push is optional; notifications remain in-app */ });
  }, [refresh, recover, loadSites]);

  useEffect(() => {
    if (!IS_LIVE) return;
    let cancelled = false;
    (async () => {
      try {
        fetch(`${API_URL}/v1/capabilities`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (!cancelled && j) setCapabilities(j.capabilities); }).catch(() => { /* server enforces regardless */ });
        const state = await signInSandbox();
        if (cancelled) return;
        setAuth(state);
        if (state === 'signed-in') await load();
        else await loadSites(); // public registry is visible before sign-in
      } catch (e) {
        if (!cancelled) {
          setError(`Live data unavailable. ${describeError(e)}`);
          await loadSites().catch(() => { /* offline copy or reference list now on screen */ });
        }
      }
    })();
    return () => { cancelled = true; stopPolling(); };
  }, [load, loadSites, stopPolling]);

  /** Re-read the registry so a tariff published in Operations shows up here. */
  const refreshSites = useCallback(async () => {
    try { await loadSites(); } catch (e) { setError(describeError(e)); }
  }, [loadSites]);

  const activeVehicle = (ix: number) => vehiclesRef.current[ix] ?? vehiclesRef.current[0] ?? null;

  const start = useCallback(async (siteId: string, vehicleIx: number): Promise<boolean> => {
    if (capabilities?.charging?.mode === 'off') { setError('Charging is not available in this Tropos deployment yet. Station information is shown for reference only.'); return false; }
    const site: Site = siteById(siteId);
    const veh = activeVehicle(vehicleIx);
    const connectorNo = pickConnector(site, veh?.inlet ?? 'CCS2');
    if (!connectorNo) { setError(`No ${veh?.inlet ?? 'compatible'} connector is free at ${site.name} right now.`); return false; }
    try {
      const s = await api.startSession({ siteId: site.id, connectorNo, ...(veh ? { vehicleId: veh.id } : {}) });
      if (s.state === 'failed') { setError(`The charger did not start: ${s.failureReason ?? 'unknown reason'}`); return false; }
      setSession(s);
      setRecovered(false);
      pollSession(s.id);
      return true;
    } catch (e) {
      if (e instanceof TroposApiError && /payment_declined|insufficient/.test(e.message)) { setDeclined(true); return false; }
      setError(describeError(e));
      return false;
    }
  }, [pollSession, capabilities]);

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
    ready, error, dismissError: () => setError(null), sitesV, sitesCachedAt, sitesUnavailable, refreshSites, capabilities,
    balanceXcd: balanceMinor == null ? null : balanceMinor / 100, ledger, history, vehicles, cases,
    session, setSession, declined, closeDeclined: () => setDeclined(false),
    start, stop, topup, reportIssue, refresh,
    auth, recovered, dismissRecovered: () => setRecovered(false),
    signIn: async () => { try { if ((await oidcSignIn()) === 'signed-in') { setAuth('signed-in'); await load(); return true; } return false; } catch (e) { setError(describeError(e)); return false; } },
    signOut: async () => { stopPolling(); await authSignOut(); setAuth(IS_LIVE ? 'sign-in-required' : 'signed-in'); setSession(null); setHistory([]); setNotifications([]); setMe(null); },
    notifications, unread: notifications.filter((n) => !n.readAt).length,
    markAllRead: async () => { try { await api.request('POST', '/v1/notifications/read', {}); await refresh(); } catch (e) { setError(describeError(e)); } },
    privacy, me,
    setNotify: async (k: 'session' | 'receipts' | 'support' | 'fleet', on: boolean) => { try { await api.request('POST', '/v1/me/privacy', { notify: { [k]: on } }); await refresh(); } catch (e) { setError(describeError(e)); } },
    acknowledgeNotice: async () => { try { await api.request('POST', '/v1/me/privacy', { acknowledgeNotice: privacy?.currentNoticeVersion }); await refresh(); } catch (e) { setError(describeError(e)); } },
    exportData: async () => { try { const b = await api.request('POST', '/v1/me/export', {}); await deliverFile(`tropos-export-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(b, null, 2), 'application/json'); return true; } catch (e) { setError(describeError(e)); return false; } },
    requestErasure: async () => { try { await api.request('POST', '/v1/me/erasure', { confirm: 'ERASE MY ACCOUNT' }); await refresh(); return true; } catch (e) { setError(describeError(e)); return false; } },
    downloadReceipt: async (sessionId: string, name: string) => { try { const html = await api.request<string>('GET', `/v1/sessions/${sessionId}/receipt`); await deliverFile(`${name}.html`, html, 'text/html'); return true; } catch (e) { setError(describeError(e)); return false; } },
    /** Grant read-only telematics for one vehicle. Remote commands are never requested (no scope exists). */
    grantTelematics: async (vehicleIx: number, scopes: ('soc' | 'range' | 'charge_state' | 'location' | 'odometer' | 'trips')[]) => {
      const veh = vehiclesRef.current[vehicleIx] ?? vehiclesRef.current[0];
      if (!veh) { setError('Add a vehicle before connecting its data.'); return false; }
      try { await api.grantConsent({ vehicleId: veh.id, provider: veh.telematics.provider ?? 'sim.oem', scopes }); await refresh(); return true; } catch (e) { setError(describeError(e)); return false; }
    },
    revokeConsent: async (consentId: string) => { try { await api.revokeConsent(consentId); await refresh(); return true; } catch (e) { setError(describeError(e)); return false; } },
    resolveCode: async (code: string) => { try { return await api.request<any>('GET', `/v1/chargers/resolve?code=${encodeURIComponent(code)}`); } catch (e) { setError(describeError(e)); return null; } },
    startScanned: async (r: { siteId: string; chargerId: string; connectorNo: number }, vehicleIx: number) => {
      try {
        const veh = vehiclesRef.current[vehicleIx] ?? vehiclesRef.current[0];
        const s = await api.startSession({ siteId: r.siteId, chargerId: r.chargerId, connectorNo: r.connectorNo, ...(veh ? { vehicleId: veh.id } : {}) } as never);
        if (s.state === 'failed') { setError(`The charger did not start: ${s.failureReason ?? 'unknown reason'}`); return false; }
        setSession(s); setRecovered(false); pollSession(s.id); return true;
      } catch (e) { setError(describeError(e)); return false; }
    },
  };
}

export type LiveDriver = ReturnType<typeof useLiveDriver>;
