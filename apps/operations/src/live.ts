// Tropos Operations ↔ Tropos Core.
//
// The ported design logic (OpsApp) still owns layout, interaction state and the
// screens that are not yet backed by the API. For connected screens, applyLive()
// rebuilds the design's lists from persisted Core records in exactly the shape the
// template renders, and wires actions to real API calls (audited server-side).
//
// Connected (sandbox data): operator overview, chargers + commands, sessions,
// disputes (refund/decline), support inbox (replies), tariffs (versioned publish),
// revenue; fleet overview, vehicles, readiness (assignments), cost analytics;
// portfolio, departments (budgets), users & access; national overview; site
// performance (host statement); organisations, system health, audit log; fleet
// driver's vehicle; energy flow. Others remain design samples and say so.
import { beginSignIn, completeSignIn, createSessionHolder, createTroposClient, TroposApiError, type KeyValueStore, type OidcSettings } from '@tropos/api-client';

export type Role = 'fleet' | 'operator' | 'orgrole' | 'ministry' | 'host' | 'admin' | 'driver' | 'energy';

/** Development sign-in: each design role maps to a synthetic sandbox account. */
export const ROLE_ACCOUNTS: Record<Role, string> = {
  fleet: 'fleet.manager@example.invalid', operator: 'operator@example.invalid', orgrole: 'org.admin@example.invalid', ministry: 'ministry@example.invalid',
  host: 'host@example.invalid', admin: 'admin@example.invalid', driver: 'fleet.driver@example.invalid', energy: 'host@example.invalid',
};
export const CONNECTED_VIEWS = new Set(['op-overview', 'chargers', 'sessions', 'disputes', 'support', 'tariffs', 'revenue', 'fleet-overview', 'vehicles', 'readiness', 'costs',
  'portfolio', 'departments', 'access', 'national', 'host-site', 'admin', 'health', 'audit', 'driver', 'energy']);

const API = (import.meta.env.VITE_TROPOS_API_URL as string | undefined) ?? '/api';
const tokens = new Map<string, string>();
try { const raw = sessionStorage.getItem('tropos.ops.tokens'); if (raw) for (const [k, v] of Object.entries(JSON.parse(raw))) tokens.set(k, v as string); } catch { /* storage unavailable */ }
const saveTokens = () => { try { sessionStorage.setItem('tropos.ops.tokens', JSON.stringify(Object.fromEntries(tokens))); } catch { /* ignore */ } };

export interface Live { role: Role; email: string; me: any; tenantId: string | null; tenants: { id: string; name: string }[]; data: Record<string, any>; loadedAt: string }

// ── Authentication ──────────────────────────────────────────────────────────
// Demo profile: each design role signs in as a synthetic sandbox account (dev sign-in).
// Staging/production: one real person signs in with the managed identity provider
// (authorization code + PKCE); the roles shown are exactly that person's memberships.
const webStore: KeyValueStore = {
  get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* ignore */ } },
};
export interface AuthInfo { profile: 'demo' | 'staging' | 'production'; mode: 'dev' | 'oidc'; oidc: OidcSettings | null; notice: string }
export let AUTH: AuthInfo = { profile: 'demo', mode: 'dev', oidc: null, notice: '' };
const holder = createSessionHolder(webStore, (rt) => createTroposClient({ baseUrl: API }).refreshSession(rt), 'tropos.ops.session');

/** Read /v1/meta; finish an OIDC redirect if we are on /auth/callback. Returns whether a person must sign in. */
export async function initAuth(): Promise<{ signInRequired: boolean; error?: string }> {
  const meta: any = await createTroposClient({ baseUrl: API }).meta();
  const oidc = meta.authMode === 'oidc' && meta.auth?.issuer && meta.auth?.clientId
    ? { issuer: meta.auth.issuer, clientId: meta.auth.clientId, audience: meta.auth.audience, redirectUri: `${location.origin}/auth/callback` } : null;
  AUTH = { profile: meta.profile ?? 'demo', mode: meta.authMode, oidc, notice: meta.notice ?? '' };
  if (AUTH.mode !== 'oidc') return { signInRequired: false };
  if (!oidc) return { signInRequired: true, error: 'Sign-in is not configured (OIDC_CLIENT_ID missing on the API).' };
  if (location.pathname === '/auth/callback') {
    try {
      const idToken = await completeSignIn(oidc, location.href, webStore);
      await holder.set(await createTroposClient({ baseUrl: API }).exchangeSession(idToken));
    } catch (e) { history.replaceState(null, '', '/'); return { signInRequired: true, error: e instanceof Error ? e.message : 'Sign-in failed' }; }
    history.replaceState(null, '', '/');
  }
  return { signInRequired: !(await holder.accessToken()) };
}
export async function signIn() { if (AUTH.oidc) location.assign(await beginSignIn(AUTH.oidc, webStore)); }
export async function signOut() {
  try { if (AUTH.mode === 'oidc') await clientFor('', null).logout(); } catch { /* already signed out */ }
  await holder.clear(); tokens.clear(); saveTokens();
}

/** Operations roles a membership unlocks (staging shows only these). */
export const ROLE_OF: Record<string, Role[]> = {
  charge_operator: ['operator'], fleet_manager: ['fleet'], org_admin: ['orgrole'], gov_analyst: ['ministry'], utility_analyst: ['ministry'],
  site_host: ['host'], platform_admin: ['admin'], fleet_driver: ['driver'], energy_manager: ['energy'], energy_owner: ['energy'],
};
export function rolesFor(me: any): Role[] { return [...new Set((me?.memberships ?? []).flatMap((m: any) => ROLE_OF[m.role] ?? []))] as Role[]; }

export function clientFor(email: string, tenant: string | null) {
  if (AUTH.mode === 'oidc') return createTroposClient({ baseUrl: API, getToken: () => holder.accessToken(), onUnauthorized: () => holder.refresh(), getTenant: () => tenant, timeoutMs: 15_000 });
  return createTroposClient({ baseUrl: API, getToken: () => tokens.get(email) ?? null, getTenant: () => tenant, timeoutMs: 15_000 });
}

async function token(email: string) {
  if (AUTH.mode === 'oidc') return;
  if (tokens.has(email)) return;
  const r = await createTroposClient({ baseUrl: API }).devLogin(email);
  tokens.set(email, r.token);
  saveTokens();
}

const settle = async <T>(p: Promise<T>): Promise<T | null> => { try { return await p; } catch { return null; } };

export async function loadLive(role: Role, tenantId: string | null = null): Promise<Live> {
  const email = AUTH.mode === 'oidc' ? 'session' : ROLE_ACCOUNTS[role];
  await token(email);
  let c = clientFor(email, tenantId);
  let me: any;
  try { me = await c.me(); } catch (e) {
    if (e instanceof TroposApiError && e.status === 401 && AUTH.mode === 'oidc') throw e;
    if (e instanceof TroposApiError && e.status === 401) { tokens.delete(email); saveTokens(); await token(email); c = clientFor(email, tenantId); me = await c.me(); } else throw e;
  }
  const allMe = tenantId ? await clientFor(email, null).me() : me;
  const tenants = [...new Map(allMe.memberships.map((m: any) => [m.tenantId, { id: m.tenantId, name: m.tenantName }])).values()] as { id: string; name: string }[];
  const d: Record<string, any> = {};
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = today.slice(0, 8) + '01';
  if (role === 'operator') {
    const [chargers, sessions, cases, disputes, tariffs, sites, report, payments] = await Promise.all([
      c.request('GET', '/v1/chargers'), c.request('GET', '/v1/sessions?scope=tenant&limit=500'), settle(c.supportCases()), settle(c.supportCases('disputes')),
      settle(c.tariffs()), c.sites(), settle(c.operatorReport({ from: monthStart })), settle(c.payments()),
    ]);
    Object.assign(d, { chargers: chargers.data, sessions: sessions.data, cases: cases?.data ?? [], disputes: disputes?.data ?? [], tariffs: tariffs?.data ?? [], sites: sites.data, report, payments: payments?.data ?? [] });
  }
  if (role === 'fleet') {
    const [ready, costs, costsMtd, sessions] = await Promise.all([c.fleetReadiness(), c.fleetCosts(), c.fleetCosts({ from: monthStart }), c.request('GET', '/v1/sessions?scope=tenant&limit=500')]);
    Object.assign(d, { ready: ready.data, costs, costsMtd, sessions: sessions.data });
    d.drivers = (await settle(c.request('GET', '/v1/fleet/drivers')))?.data ?? [];
  }
  if (role === 'orgrole') {
    const [deps, users, sites, invites] = await Promise.all([c.departments(), c.users(), c.sites(), settle(c.request('GET', '/v1/invitations'))]);
    Object.assign(d, { departments: deps.data, users: users.data, sites: sites.data.filter((s: any) => s.operatorTenantId === me.memberships[0]?.tenantId), invitations: invites?.data ?? [] });
  }
  if (role === 'ministry') {
    const [nat, sites] = await Promise.all([c.nationalReport({ from: `${today.slice(0, 4)}-01-01` }), c.sites()]);
    Object.assign(d, { national: nat, sites: sites.data });
  }
  if (role === 'host') {
    Object.assign(d, { statement: await c.hostStatement({ from: monthStart }) });
  }
  if (role === 'admin') {
    const [tenantsL, health, audit] = await Promise.all([c.tenants(), c.health(), c.audit()]);
    Object.assign(d, { tenants: tenantsL.data, health, audit: audit.data });
  }
  if (role === 'driver') {
    const [veh, sessions] = await Promise.all([c.vehicles(), c.sessions()]);
    Object.assign(d, { vehicles: veh.data, sessions: sessions.data });
  }
  if (role === 'energy') {
    const site = await c.energySite('esite_coral_resort', { bucket: 'hour', from: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10) });
    const rec = await settle(c.recommendations('esite_coral_resort'));
    Object.assign(d, { site, rec });
  }
  if ((me.permissions ?? []).includes('audit.read')) d.audit = d.audit ?? (await settle(c.audit()))?.data ?? [];
  return { role, email, me, tenantId, tenants, data: d, loadedAt: new Date().toISOString() };
}

// ── helpers ────────────────────────────────────────────────────────────────
const ST = {
  ready: ['#E6F4F0', '#0E8F6E', '#0A6E55'], charging: ['#EEF1FE', '#2B54D8', '#2B54D8'], waiting: ['#F1F0EC', '#9A9DA8', '#6B6E7A'],
  attention: ['#FDF6E7', '#B4700A', '#7A4E06'], offline: ['#FDF1EF', '#C13B2E', '#8E2B20'],
} as const;
const hm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Grenada' }) : '—');
const dayHm = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Grenada' }) : '—');
const ago = (iso: string | null) => {
  if (!iso) return 'never';
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  return s < 90 ? `${Math.round(s)} s` : s < 5400 ? `${Math.round(s / 60)} m` : s < 172_800 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86400)} d`;
};
const dur = (a: string | null, b: string | null) => {
  if (!a) return '—';
  const sec = Math.max(0, Math.round(((b ? Date.parse(b) : Date.now()) - Date.parse(a)) / 1000));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? `${h}:${String(m).padStart(2, '0')}` : String(m).padStart(2, '0')) + ':' + String(s).padStart(2, '0');
};
const kwhS = (v: number) => `${Math.round(v).toLocaleString('en-GB').replace(/,/g, ' ')} kWh`;
const pct = (v: number | null) => (v == null ? '—' : `${(v * 100).toFixed(1)}%`);
const xcd = (m: { amountMinor: number } | null | undefined) => (m ? m.amountMinor / 100 : 0);

/** Values the template binds to in addition to the design's own. */
export interface LiveExtras {
  isDemo: boolean; roleVisible: (r: string) => boolean; signOut: () => void;
  bannerTitle: string; bannerText: string; dataNotice: string; dataNoticeBg: string; sampleNotice: string;
  tariffLive: boolean; tariffSiteName: string; tariffDraft: string; setTariffDraft: (e: any) => void; publishTariff: () => void;
}

export interface Helpers {
  s: any; cur: string;
  money: (xcd: number, dp?: number) => string;
  setState: (patch: any) => void;
  toast: (msg: string, tone?: string) => void;
  reload: () => void;
  client: ReturnType<typeof clientFor>;
  apiError: (e: unknown) => string;
}

/** Replace design fixtures with Core data for connected views. Returns the patched values. */
export function applyLive(out: any, live: Live, h: Helpers): any {
  const d = live.data;
  const { s, money, cur } = h;
  const o: any = { ...out };
  const fail = (e: unknown) => h.toast(h.apiError(e), 'warn');
  o.org = live.tenants.find((t) => t.id === (live.tenantId ?? live.tenants[0]?.id))?.name ?? out.org;
  o.dataNotice = AUTH.profile === 'demo' ? `Sandbox · Tropos Core · synthetic data · signed in as ${live.me.user.displayName}`
    : `${AUTH.profile === 'staging' ? 'Staging (closed beta) · chargers, payments and vendor data are simulated' : 'Tropos Core'} · signed in as ${live.me.user.displayName}`;

  // ── Operator ──
  if (live.role === 'operator') {
    const chargers = d.chargers as any[];
    const active = (d.sessions as any[]).filter((x) => ['requested', 'authorising', 'handshake', 'charging', 'suspended', 'finishing'].includes(x.state));
    const completed = (d.sessions as any[]).filter((x) => x.state === 'completed');
    const todayKey = new Date().toISOString().slice(0, 10);
    const today = completed.filter((x) => (x.endedAt ?? '').slice(0, 10) === todayKey);
    const online = chargers.filter((c) => c.lifecycle === 'live' && c.freshness === 'live');
    const offline = chargers.filter((c) => c.lifecycle === 'live' && c.freshness !== 'live');
    const faulted = chargers.filter((c) => c.connectors.some((k: any) => k.status === 'faulted'));
    const mtdGross = (d.report?.sites ?? []).reduce((a: number, r: any) => a + xcd(r.gross), 0);
    const util = chargers.filter((c) => c.utilisation30d != null);
    o.opKpis = [
      { label: 'CHARGERS ONLINE', value: String(online.length), note: `of ${chargers.filter((c) => c.lifecycle === 'live').length} live`, color: '#14151A' },
      { label: 'CHARGERS OFFLINE', value: String(offline.length), note: `${faulted.length} with a faulted connector`, color: offline.length ? '#C13B2E' : '#14151A' },
      { label: 'ACTIVE SESSIONS', value: String(active.length), note: `across ${new Set(active.map((x) => x.siteId)).size} sites`, color: '#2B54D8' },
      { label: 'ENERGY TODAY', value: kwhS(today.reduce((a, x) => a + (x.energyKwh ?? 0), 0)), note: `${today.length} completed sessions`, color: '#14151A' },
      { label: 'REVENUE TODAY', value: cur + ' ' + money(today.reduce((a, x) => a + xcd(x.gross), 0)), note: 'gross, VAT-inclusive', color: '#14151A' },
      { label: 'REVENUE MTD', value: cur + ' ' + money(mtdGross), note: 'gross, VAT-inclusive', color: '#14151A' },
      { label: 'UTILISATION', value: pct(util.length ? util.reduce((a, c) => a + c.utilisation30d, 0) / util.length : null), note: '30-day average', color: '#14151A' },
    ].slice(0, out.opKpis.length);
    o.opAlerts = [
      ...faulted.map((c) => ({ title: `${c.ocppId} has a faulted connector`, body: `${c.siteName} · ${c.connectors.filter((k: any) => k.status === 'faulted').map((k: any) => k.note ?? `connector ${k.connectorNo}`).join('; ')}`, dot: '#C13B2E', tag: 'FAULT' })),
      ...offline.map((c) => ({ title: `${c.ocppId} no heartbeat for ${ago(c.lastSeenAt)}`, body: `${c.siteName} · last message ${dayHm(c.lastSeenAt)}`, dot: '#C13B2E', tag: 'OFFLINE' })),
      ...(d.disputes as any[]).filter((x) => x.state !== 'resolved').slice(0, 2).map((x) => ({ title: `${x.id} dispute open ${Math.round(x.ageHours)} h`, body: `${x.siteName ?? ''} · ${x.description}`, dot: '#B4700A', tag: 'DISPUTE' })),
    ].slice(0, 4);
    const days = Array.from({ length: 14 }, (_, i) => new Date(Date.now() - (13 - i) * 86_400_000).toISOString().slice(0, 10));
    const perDay = days.map((k) => completed.filter((x) => (x.endedAt ?? '').slice(0, 10) === k).reduce((a, x) => a + xcd(x.gross), 0));
    const max = Math.max(1, ...perDay);
    o.revBars = perDay.map((v, i) => ({ h: Math.max(2, Math.round((v / max) * 100)) + '%', c: i === 13 ? '#174C4F' : '#BFD1CF' }));

    o.chargers = chargers.map((c) => {
      const conn = c.connectors as any[];
      const status = c.lifecycle !== 'live' ? c.lifecycle : conn.every((k) => k.status === 'planned') ? 'planned' : conn.some((k) => k.status === 'faulted') ? 'faulted' : c.freshness !== 'live' ? (c.freshness === 'unavailable' ? 'offline' : 'unknown') : conn.some((k) => k.status === 'inuse') ? 'charging' : conn.some((k) => k.status === 'available') ? 'available' : 'offline';
      const k = ST[status === 'available' ? 'ready' : status === 'charging' ? 'charging' : status === 'faulted' || status === 'offline' ? 'offline' : 'waiting'];
      const hb = { live: ['#E6F4F0', '#0A6E55'], stale: ['#FDF6E7', '#7A4E06'], unavailable: ['#F3F1EC', '#6B6E7A'] }[c.freshness as 'live'];
      const maxKw = Math.max(...conn.map((x) => x.powerKw));
      return {
        id: c.ocppId, chargerId: c.id, site: c.siteName, hw: [c.vendor, c.model].filter(Boolean).join(' ') || '—', power: `${maxKw} kW`,
        connectors: conn.map((x) => `${x.standard} ${x.status}`).join(' · '), util: pct(c.utilisation30d),
        status: status.toUpperCase(), stBg: k[0], stDot: k[1], stFg: k[2],
        hbState: String(c.freshness).toUpperCase(), hbBg: hb[0], hbFg: hb[1], lastSeen: c.lastSeenAt ? `${dayHm(c.lastSeenAt)} · ${ago(c.lastSeenAt)} ago` : 'never reported',
        open: () => h.setState({ modal: { id: c.ocppId, chargerId: c.id, site: c.siteName, status: status.toUpperCase(), heartbeat: ago(c.lastSeenAt), util: pct(c.utilisation30d), fresh: c.freshness, last: dayHm(c.lastSeenAt) }, confirm: null, sent: false, cmd: null }),
      };
    });
    // Command modal → real command lifecycle from the API (never inferred).
    o.confirmSend = async () => {
      const m = s.modal;
      if (!m || s.cmd) return;
      const act = s.confirm as string;
      const command = act === 'HARD RESET' ? 'hard_reset' : act === 'REMOTE STOP' ? 'remote_stop' : 'remote_start';
      h.setState({ cmd: { action: act, phase: 'submitted', at: hm(new Date().toISOString()) } });
      try {
        if (command !== 'hard_reset') { h.setState({ cmd: { action: act, phase: 'rejected', at: hm(new Date().toISOString()) } }); h.toast('Remote start/stop is driven from a charging session in this build — use Tropos Driver, or Hard reset here.', 'info'); return; }
        const r = await h.client.chargerCommand(m.chargerId, { command, reason: 'Operator console' });
        h.setState({ cmd: { action: act, phase: r.state, at: hm(r.updatedAt) } });
        h.toast(`${m.id}: ${r.state}${r.detail ? ' — ' + r.detail : ''}`, r.state === 'completed' ? 'ok' : 'warn');
        h.reload();
      } catch (e) { h.setState({ cmd: { action: act, phase: 'timeout', at: hm(new Date().toISOString()) } }); fail(e); }
    };

    o.opSessions = (d.sessions as any[]).slice(0, 60).map((x) => {
      const label = x.state !== 'completed' ? (x.state === 'failed' ? 'FAILED' : 'IN PROGRESS') : x.paymentMethod === 'fleet_account' ? 'INVOICED' : x.paymentStatus === 'captured' ? 'PAID' : (x.paymentStatus ?? '—').toUpperCase();
      const k = label === 'PAID' || label === 'INVOICED' ? ST.ready : label === 'FAILED' ? ST.offline : ST.waiting;
      return { id: x.receiptNumber ?? x.id.slice(0, 14), driver: x.vehiclePlate ?? (x.paymentMethod === 'fleet_account' ? 'Fleet account' : 'Driver (private)'), charger: `${x.chargerOcppId} · ${x.connectorNo}`,
        start: dayHm(x.startedAt ?? x.requestedAt), dur: dur(x.startedAt, x.endedAt), kwh: x.energyKwh == null ? '—' : x.energyKwh.toFixed(1), cost: x.gross ? money(xcd(x.gross), 2) : '—', rawCost: xcd(x.gross),
        payment: label, pBg: k[0], pDot: k[1], pFg: k[2] };
    });

    // Disputes: real cases; refund/decline via the decision API (outbox-backed refunds).
    const cases = (d.disputes as any[]);
    if (cases.length) {
      const selIx = Math.min(s.caseIx || 0, cases.length - 1);
      const slaOf = (x: any) => x.decision === 'refund' ? 'REFUNDED' : x.decision === 'decline' ? 'DECLINED' : x.state === 'waiting' ? 'AWAITING DRIVER' : x.ageHours > 24 ? 'BREACH' : 'ON TRACK';
      const slaStyle = (sla: string) => sla === 'BREACH' ? ['#FDF1EF', '#8E2B20'] : sla === 'AWAITING DRIVER' ? ['#FDF6E7', '#7A4E06'] : sla === 'DECLINED' ? ['#F2F0EB', '#54576A'] : sla === 'REFUNDED' ? ['#E7F0EE', '#0E3336'] : ['#E6F4F0', '#0A6E55'];
      o.cases = cases.map((x, i) => { const sla = slaOf(x); const [sb, sf] = slaStyle(sla); const active = i === selIx; return {
        id: x.id.replace(/^sup_/, 'CS-').toUpperCase(), driver: x.reporter, site: x.siteName ?? '—', tx: x.receiptNumber ?? '—', reason: x.description, amountLabel: money((x.requestedAmountMinor ?? x.paidMinor ?? 0) / 100, 2),
        age: x.ageHours < 24 ? `${Math.round(x.ageHours)}h` : `${Math.round(x.ageHours / 24)}d`, sla, slaBg: sb, slaFg: sf,
        pick: () => h.setState({ caseIx: i, refundKind: null, declineReason: '' }), pressed: active ? 'true' : 'false', bg: active ? '#F1F3FE' : '#fff', border: active ? '1px solid #2B54D8' : '1px solid #E4E2DD' }; });
      const sel = cases[selIx];
      const selSla = slaOf(sel);
      const evidence = sel.evidence ? `${sel.evidence.energyKwh == null ? '—' : sel.evidence.energyKwh.toFixed(1)} kWh measured at the charge point${sel.evidence.failureReason ? ' · ' + sel.evidence.failureReason : ''}` : 'No session linked';
      o.sel = { ...out.sel, id: o.cases[selIx].id, driver: sel.reporter, site: sel.siteName ?? '—', tx: sel.receiptNumber ?? '—', reason: sel.description, claim: sel.description, kwh: sel.evidence?.energyKwh?.toFixed(1) ?? '—',
        amountLabel: money((sel.paidMinor ?? 0) / 100, 2), partialLabel: money((sel.requestedAmountMinor ?? sel.paidMinor ?? 0) / 100, 2), evidence, sla: selSla };
      o.refundAmount = s.refundKind === 'decline' ? money(0, 2) : money(((s.refundKind === 'partial' ? sel.requestedAmountMinor : null) ?? sel.paidMinor ?? 0) / 100, 2);
      o.refundWarning = s.refundKind === 'decline'
        ? 'The driver sees your reason in Tropos Driver. The decision and your user id are written to the audit log.'
        : 'Sandbox: the refund goes through the payment outbox to the simulated provider (wallet refunds credit the driver\u2019s wallet). Your user id is written to the audit log.';
      o.caseClosed = !!sel.decision;
      o.refundDone = !!sel.decision || sel.state === 'waiting';
      o.refundDoneText = sel.decision === 'refund' ? 'Refund recorded · processed through the payment outbox · written to the audit log' : sel.decision === 'decline' ? 'Decline recorded · the driver sees your reason' : 'Driver asked for more detail · waiting on them';
      o.commitRefund = async () => {
        const kind = s.refundKind;
        h.setState({ busy: 'refund' });
        try {
          if (kind === 'decline') await h.client.decideCase(sel.id, { decision: 'decline', reason: (s.declineReason || '').trim() });
          else await h.client.decideCase(sel.id, { decision: 'refund', amountMinor: kind === 'partial' ? sel.requestedAmountMinor ?? undefined : sel.paidMinor ?? undefined, reason: kind === 'partial' ? 'Partial refund — operator review of meter evidence' : 'Full refund — operator review of meter evidence' });
          h.toast(kind === 'decline' ? `${o.cases[selIx].id} declined; the driver sees your reason.` : `Refund recorded on ${o.cases[selIx].id}.`);
          h.setState({ busy: '', refundKind: null, declineReason: '' }); h.reload();
        } catch (e) { h.setState({ busy: '' }); fail(e); }
      };
      o.askDriver = async () => {
        if (sel.decision) { h.toast(`${o.cases[selIx].id} is already decided.`, 'info'); return; }
        try { await h.client.replyCase(sel.id, { body: 'Could you share a photo of the vehicle display or the time you unplugged?', state: 'waiting' }); h.toast('Driver asked for more detail.'); h.reload(); } catch (e) { fail(e); }
      };
      const open = cases.filter((x) => !x.decision);
      const refundedMtd = (d.payments as any[]).reduce((a, p) => a + xcd(p.refunded), 0);
      o.disputeKpis = out.disputeKpis.map((k: any) => k.label === 'OPEN CASES' ? { ...k, value: String(open.length), note: `${open.filter((x) => x.state === 'waiting').length} awaiting the driver` }
        : k.label === 'REFUNDED MTD' ? { ...k, value: cur + ' ' + money(refundedMtd, 2), note: 'processed refunds' }
        : k.label === 'BREACHING SLA' ? { ...k, value: String(open.filter((x) => x.ageHours > 24).length), note: 'open over 24 h' }
        : { ...k, value: '—', note: 'not yet calculated from records' });
    }

    // Support inbox (non-billing cases) + replies.
    const sup = (d.cases as any[]).filter((x) => x.category !== 'billing' || !x.requestedAmountMinor);
    if (sup.length) {
      const pick = sup.find((x) => x.id === s.supportPickLive) ?? sup[0];
      const stS = (st: string) => st === 'resolved' ? ['#E6F4F0', '#0A6E55'] : st === 'waiting' ? ['#FDF6E7', '#7A4E06'] : ['#EEF1FE', '#2B54D8'];
      o.supportRows = sup.map((x) => { const [bg, fg] = stS(x.state); const on = x.id === pick.id; return {
        id: x.id.replace(/^sup_/, 'SP-').toUpperCase(), channel: x.channel === 'in_app' ? 'In-app' : x.channel === 'whatsapp' ? 'WhatsApp' : x.channel === 'phone' ? 'Phone' : x.channel, who: x.reporter, subject: x.description,
        session: x.receiptNumber ?? '—', owner: x.state === 'open' ? 'Unassigned' : 'Operator', age: x.ageHours < 24 ? `${Math.round(x.ageHours)}h` : `${Math.round(x.ageHours / 24)}d`, state: x.state.toUpperCase().replace('_', ' '), bg, fg,
        pick: () => h.setState({ supportPickLive: x.id }), pressed: on ? 'true' : 'false', rowBg: on ? '#F7F9FF' : 'transparent' }; });
      o.supportHeading = `${sup.filter((x) => x.state !== 'resolved').length} open · from Tropos Core`;
      o.replyTarget = `${pick.id.replace(/^sup_/, 'SP-').toUpperCase()} · ${pick.reporter} via ${pick.channel}`;
      o.replies = out.replies.map((r: any) => ({ label: r.label, send: async () => {
        if (pick.state === 'resolved') { h.toast('This case is resolved. Pick an open case first.', 'warn'); return; }
        try { await h.client.replyCase(pick.id, { body: `[Standard reply] ${r.label}`, state: 'waiting' }); h.toast(`“${r.label}” sent. The case is now waiting on the driver.`); h.reload(); } catch (e) { fail(e); }
      } }));
    }

    // Tariffs: current version of the selected site + history; publish creates a new version.
    const tSites = (d.sites as any[]).filter((x) => x.operatorTenantId === 'ten_reap' || x.operatorTenantId === live.me.memberships[0]?.tenantId);
    const tSiteId = s.tariffSite ?? 'reap-grand-anse';
    const cur0 = (d.tariffs as any[]).find((t) => t.siteId === tSiteId && t.current);
    if (cur0) {
      o.tariffLive = true;
      o.tariffRows = [
        { label: 'Energy', note: 'Per kWh delivered · VAT-inclusive', value: `${cur} ${money(cur0.energyPriceMinorPerKwh / 100, 2)}` },
        { label: 'Connection fee', note: 'Once per session', value: cur0.sessionFeeMinor ? `${cur} ${money(cur0.sessionFeeMinor / 100, 2)}` : '—' },
        { label: 'Idle fee', note: `Per minute after ${cur0.idleGraceMin} min grace`, value: cur0.idleFeeMinorPerMin ? `${cur} ${money(cur0.idleFeeMinorPerMin / 100, 2)}` : '—' },
        { label: 'VAT', note: 'From territory configuration (GD) — confirm with an accountant', value: `${Math.round(cur0.taxRate * 100)}%` },
        { label: 'Version', note: `Effective ${dayHm(cur0.effectiveFrom)}`, value: cur0.id.replace(/^trf_/, '') },
      ];
      o.tariffAssign = tSites.slice(0, 12).map((site) => { const t = (d.tariffs as any[]).find((x) => x.siteId === site.id && x.current); return { scope: site.name, detail: `${(d.tariffs as any[]).filter((x) => x.siteId === site.id).length} version(s) · ${site.lifecycle}`, rate: t ? `${cur} ${money(t.energyPriceMinorPerKwh / 100, 2)}/kWh` : 'no tariff', pick: () => h.setState({ tariffSite: site.id }) }; });
      o.tariffExample = `Version history is kept: sessions are priced by the version in force when they started. Publishing never edits an existing version.`;
      o.tariffSiteName = tSites.find((x) => x.id === tSiteId)?.name ?? tSiteId;
      o.tariffDraft = s.tariffDraft ?? String((cur0.energyPriceMinorPerKwh / 100).toFixed(2));
      o.setTariffDraft = (e: any) => h.setState({ tariffDraft: e.target.value });
      o.publishTariff = async () => {
        const v = Math.round(parseFloat(String(o.tariffDraft).replace(',', '.')) * 100);
        if (!Number.isFinite(v) || v < 0 || v > 1000) { h.toast('Enter a price between 0.00 and 10.00 EC$/kWh.', 'warn'); return; }
        if (v === cur0.energyPriceMinorPerKwh) { h.toast('That is the price already in force. Change it before publishing a new version.', 'info'); return; }
        try { await h.client.publishTariff(tSiteId, { energyPriceMinorPerKwh: v, idleFeeMinorPerMin: cur0.idleFeeMinorPerMin, idleGraceMin: cur0.idleGraceMin, sessionFeeMinor: cur0.sessionFeeMinor, reason: 'Published from Tropos Operations' });
          h.toast(`New tariff version published for ${o.tariffSiteName}. Drivers see it immediately.`); h.setState({ tariffDraft: undefined }); h.reload(); } catch (e) { fail(e); }
      };
    }

    // Revenue: from priced sessions (no invented costs).
    const sites = (d.report?.sites ?? []) as any[];
    const gross = sites.reduce((a, r) => a + xcd(r.gross), 0), net = sites.reduce((a, r) => a + xcd(r.net), 0), tax = sites.reduce((a, r) => a + xcd(r.tax), 0);
    const kwh = sites.reduce((a, r) => a + r.energyKwh, 0);
    const refunded = (d.payments as any[]).reduce((a, p) => a + xcd(p.refunded), 0);
    const L = (label: string, note: string, value: string, strong = false, color = '#C9C6BE') => ({ label, note, value, color, font: strong ? '600 14px Archivo,sans-serif' : '500 13.5px Archivo,sans-serif', valueFont: (strong ? '600 15px' : '500 14px') + " 'JetBrains Mono',monospace", valueColor: strong ? '#14151A' : '#6B6E7A' });
    o.waterfall = [
      L('Gross charging revenue', `${kwhS(kwh)} delivered · month to date`, money(gross), true, '#174C4F'),
      L('VAT collected', 'Payable to the Inland Revenue Division', '−' + money(tax)),
      L('Refunds processed', 'Disputes decided this period', '−' + money(refunded)),
      L('Energy cost, card fees, host share', 'Not yet recorded in Tropos Core — add supplier and settlement data', '—'),
      L('Net charging revenue (ex-VAT, after refunds)', 'Calculated from priced sessions', money(net - refunded), true, '#E3E52C'),
    ];
    o.refunds = money(refunded, 2);
  }

  // ── Fleet manager ──
  if (live.role === 'fleet') {
    const ready = d.ready as any[];
    const status = (r: any) => r.charging ? 'charging' : r.readiness === 'READY' ? 'ready' : r.readiness === 'ACTION REQUIRED' ? 'offline' : r.readiness === 'DATA STALE' ? 'attention' : 'waiting';
    const depots = [...new Set(ready.map((r) => r.depot).filter(Boolean))] as string[];
    const vAll = ready.map((r) => {
      const st = status(r); const k = ST[st];
      const soc = r.soc.value as number | null;
      return { name: `${r.make} ${r.model}`, reg: r.plate, driver: r.assignment?.driver ?? 'Unassigned', soc: soc ?? -1, socPct: soc == null ? '—' : soc + '%',
        socColor: soc == null ? '#6B6E7A' : soc < 30 ? '#C13B2E' : soc < 60 ? '#B4700A' : '#0E8F6E', status: st === 'offline' ? 'ACTION' : st.toUpperCase(), stBg: k[0], stDot: k[1], stFg: k[2],
        range: soc == null ? '—' : Math.round((soc / 100) * r.batteryKwh * 6), depot: r.depot ?? '—', departs: r.assignment?.departureAt ? hm(r.assignment.departureAt) : '—',
        priority: r.readiness === 'ACTION REQUIRED' ? 'HIGH' : r.readiness === 'DATA STALE' || r.readiness === 'NO DATA' ? 'MED' : 'LOW', prColor: r.readiness === 'ACTION REQUIRED' ? '#C13B2E' : '#6B6E7A' };
    });
    const depotSel = s.depotLive ?? 'all';
    const shown = vAll.filter((v) => (depotSel === 'all' || v.depot === depotSel) && (s.vFilter !== 'needs' || (v.soc >= 0 && v.soc < 60) || v.status === 'ACTION') && (s.vFilter !== 'priority' || v.priority === 'HIGH'));
    const chip = (on: boolean) => ({ bg: on ? '#101116' : '#fff', fg: on ? '#fff' : '#54576A', border: on ? '#101116' : '#D8D5CF', pressed: on ? 'true' : 'false' });
    o.vehicles = shown;
    o.vehChips = [
      { label: depotSel === 'all' ? 'All depots' : depotSel, pick: () => h.setState({ depotLive: ['all', ...depots][(['all', ...depots].indexOf(depotSel) + 1) % (depots.length + 1)] }), ...chip(depotSel !== 'all') },
      { label: 'Needs charge', pick: () => h.setState({ vFilter: s.vFilter === 'needs' ? 'all' : 'needs' }), ...chip(s.vFilter === 'needs') },
      { label: 'Priority', pick: () => h.setState({ vFilter: s.vFilter === 'priority' ? 'all' : 'priority' }), ...chip(s.vFilter === 'priority') },
    ];
    o.vehCountLabel = `${shown.length === vAll.length ? 'SHOWING ' + vAll.length : shown.length + ' OF ' + vAll.length + ' SHOWN'} · ${vAll.length} IN FLEET`;
    o.vehNone = shown.length === 0;
    o.vehClear = () => h.setState({ vFilter: 'all', depotLive: 'all' });

    const counts = (st: string) => ready.filter((r) => status(r) === st).length;
    o.fleetKpis = out.fleetKpis.map((k: any) => ({
      VEHICLES: { value: String(ready.length), note: `${depots.length} depots` },
      'CHARGING NOW': { value: String(counts('charging')), note: 'sessions in progress' },
      'READY TO DEPART': { value: String(counts('ready')), note: 'at or above required SoC' },
      'ACTION REQUIRED': { value: String(ready.filter((r) => r.readiness === 'ACTION REQUIRED').length), note: 'will miss a departure' },
      'ENERGY TODAY': { value: kwhS(d.costsMtd.totals.energyKwh), note: 'month to date' },
      'COST TODAY': { value: cur + ' ' + money(xcd(d.costsMtd.totals.cost)), note: 'month to date' },
    } as any)[k.label] ? { ...k, ...({ VEHICLES: { value: String(ready.length), note: `${depots.length} depots` }, 'CHARGING NOW': { value: String(counts('charging')), note: 'sessions in progress' }, 'READY TO DEPART': { value: String(counts('ready')), note: 'at or above required SoC' }, 'ACTION REQUIRED': { value: String(ready.filter((r) => r.readiness === 'ACTION REQUIRED').length), note: 'will miss a departure' }, 'ENERGY TODAY': { value: kwhS(d.costsMtd.totals.energyKwh), note: 'month to date' }, 'COST TODAY': { value: cur + ' ' + money(xcd(d.costsMtd.totals.cost)), note: 'month to date' } } as any)[k.label] } : { ...k, value: '—', note: 'not yet calculated from records' });
    o.statusBoard = out.statusBoard.map((b: any) => ({ ...b, count: String(b.label === 'READY' ? counts('ready') : b.label === 'CHARGING' ? counts('charging') : b.label === 'WAITING' ? counts('waiting') : b.label === 'ATTENTION' ? counts('attention') : b.label === 'OFFLINE' || b.label === 'ACTION' ? counts('offline') : 0) }));
    o.alerts = ready.filter((r) => r.readiness === 'ACTION REQUIRED' || r.readiness === 'DATA STALE').slice(0, 3)
      .map((r) => ({ title: `${r.plate} · ${r.readiness === 'DATA STALE' ? 'telemetry stale' : 'will miss its departure'}`, body: r.reason, dot: r.readiness === 'DATA STALE' ? '#B4700A' : '#C13B2E', tag: r.readiness === 'DATA STALE' ? 'STALE' : 'ACTION' }));

    // Readiness: assignment edits go to the API (departure / required SoC).
    const fvIx = Math.min(s.fvIx ?? 0, ready.length - 1);
    const rawStatus = (r: any) => r.readiness === 'UNASSIGNED' ? 'WAITING' : r.readiness === 'NO DATA' ? 'OFFLINE' : r.readiness;
    const sty: any = { READY: ['#E6F4F0', '#0A6E55', '#0E8F6E'], CHARGING: ['#F1F3FE', '#2B54D8', '#2B54D8'], WAITING: ['#F2F0EB', '#54576A', '#9A9DA8'], 'DATA STALE': ['#FDF6E7', '#7A4E06', '#B4700A'], 'ACTION REQUIRED': ['#FDF1EF', '#8E2B20', '#C13B2E'], OFFLINE: ['#F2F0EB', '#54576A', '#9A9DA8'] };
    o.fleetVehicles = ready.map((r, i) => { const st = rawStatus(r); const k = sty[st]; const stale = r.freshness === 'stale'; return {
      id: r.plate, model: r.model, soc: r.soc.value == null ? '—' : r.soc.value + '%', range: r.soc.value == null ? '—' : Math.round((r.soc.value / 100) * r.batteryKwh * 6) + ' km', status: st,
      source: r.telematics === 'none' ? 'NO INTEGRATION' : 'SIM · OEM', age: r.soc.observedAt ? (stale ? `${ago(r.soc.observedAt)} ago` : `live · ${ago(r.soc.observedAt)}`) : 'no data',
      departs: r.assignment?.departureAt ? hm(r.assignment.departureAt) : '—', needs: r.assignment?.requiredSocPct != null ? r.assignment.requiredSocPct + '%' : '—',
      charger: r.charging ? `${r.charging.charger} · ${r.charging.powerKw ?? '—'} kW` : 'Not plugged in', readyBy: r.readiness,
      pick: () => h.setState({ fvIx: i, fvEdit: null }), pressed: i === fvIx ? 'true' : 'false', rowBg: i === fvIx ? '#F7F9FF' : 'transparent',
      socColor: r.soc.value == null ? '#6B6E7A' : r.soc.value < 25 ? '#C13B2E' : stale ? '#6B6E7A' : '#14151A', ageColor: stale || !r.soc.observedAt ? '#B4700A' : '#6B6E7A',
      readyColor: r.readiness === 'ACTION REQUIRED' ? '#C13B2E' : r.readiness === 'READY' ? '#0A6E55' : '#54576A', stBg: k[0], stFg: k[1], stDot: k[2] }; });
    const fv = ready[fvIx];
    if (fv) {
      o.fv = { id: fv.plate, model: fv.model, depot: fv.depot, soc: fv.soc.value == null ? '—' : fv.soc.value + '%', needs: fv.assignment?.requiredSocPct != null ? fv.assignment.requiredSocPct + '%' : '—',
        power: fv.charging?.powerKw != null ? fv.charging.powerKw + ' kW' : '—', readyBy: fv.readiness, why: fv.reason, readyLight: fv.readiness === 'ACTION REQUIRED' ? '#E58A7D' : '#E3E52C' };
      const save = async (patch: { departureAt?: string; requiredSocPct?: number }) => {
        if (!fv.assignment) { h.toast(`${fv.plate} has no assigned driver. Assign one before setting a requirement.`, 'warn'); return; }
        try {
          await h.client.assign({ vehicleId: fv.id, userId: fv.assignment.userId, departureAt: patch.departureAt ?? fv.assignment.departureAt ?? undefined, requiredSocPct: patch.requiredSocPct ?? fv.assignment.requiredSocPct ?? undefined, note: fv.assignment.note ?? undefined });
          h.toast(`${fv.plate} updated. The driver sees the new requirement in Tropos Driver.`); h.setState({ fvEdit: null }); h.reload();
        } catch (e) { fail(e); }
      };
      const nextAt = (t: string) => { const [hh, mm] = t.split(':').map(Number); let x = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate(), hh! + 4, mm!); while (x <= Date.now()) x += 86_400_000; return new Date(x).toISOString(); };
      const choice = (on: boolean) => ({ bg: on ? '#E3E52C' : 'transparent', fg: on ? '#174C4F' : '#F1F5F3', border: on ? '#E3E52C' : '#2A6467', pressed: on ? 'true' : 'false' });
      o.fvChoices = s.fvEdit === 'departs' ? ['05:30', '06:00', '06:30', '07:00', '07:30', '08:00', '09:00'].map((t) => ({ label: t, pick: () => save({ departureAt: nextAt(t) }), ...choice(hm(fv.assignment?.departureAt ?? null) === t) }))
        : s.fvEdit === 'needs' ? [50, 60, 70, 80, 90, 100].map((n) => ({ label: n + '%', pick: () => save({ requiredSocPct: n }), ...choice(fv.assignment?.requiredSocPct === n) })) : [];
      o.fvEditTitle = s.fvEdit === 'departs' ? 'NEW DEPARTURE TIME FOR ' + fv.plate : 'REQUIRED CHARGE AT DEPARTURE FOR ' + fv.plate;
      o.fvAccept = () => h.toast('Plan acceptance is recorded locally in this build; the charging schedule optimiser is not connected yet.', 'info');
      o.fvPrioritise = () => h.toast('Priority changes need the depot scheduler (not connected yet). Departure and required charge are saved to Tropos Core.', 'info');
      o.fvPause = () => h.toast('Pausing a fleet session needs an operator command on the charger; it is not exposed to fleet managers yet.', 'info');
    }
    o.readyKpis = out.readyKpis.map((k: any) => ({ ...k, value: String({ 'IN THIS WINDOW': ready.filter((r) => r.assignment?.departureAt).length, 'READY TO GO': ready.filter((r) => r.readiness === 'READY').length, CHARGING: ready.filter((r) => r.charging).length, 'WAITING BY PLAN': ready.filter((r) => r.readiness === 'WAITING').length, 'ACTION REQUIRED': ready.filter((r) => r.readiness === 'ACTION REQUIRED').length, 'STALE TELEMETRY': ready.filter((r) => r.freshness === 'stale').length }[k.label as 'CHARGING'] ?? k.value) }));
    const stale = ready.filter((r) => r.freshness === 'stale');
    o.staleBanner = stale.length ? `${stale.length} vehicle${stale.length === 1 ? ' has' : 's have'} not reported recently (${stale.map((r) => r.plate).join(', ')}). Their battery levels are the last known values, not current ones. Do not dispatch on these figures.` : 'Every connected vehicle has reported recently.';
    o.readyScope = `${ready.length} vehicles · ${ready.filter((r) => r.soc.value == null).length} have no telematics integration and show no battery figure.`;

    // Costs
    const rows = (d.costs.data as any[]).filter((r) => r.sessions > 0).sort((a, b) => b.cost.amountMinor - a.cost.amountMinor);
    const maxC = Math.max(1, ...rows.map((r) => r.cost.amountMinor));
    o.costRows = rows.slice(0, 10).map((r) => ({ name: `${r.plate} · ${r.model}`, w: Math.round((r.cost.amountMinor / maxC) * 100) + '%', value: money(xcd(r.cost)), perKm: r.costPerKm ? money(xcd(r.costPerKm), 2) : '—' }));
    const t = d.costsMtd.totals;
    const km = (d.costsMtd.data as any[]).reduce((a, r) => a + r.estKm, 0);
    o.costKpis = out.costKpis.map((k: any) => ({ ...k, ...({ 'ENERGY MTD': { value: Math.round(t.energyKwh).toLocaleString('en-GB').replace(/,/g, ' '), note: 'kWh' }, 'COST MTD': { value: money(xcd(t.cost)), note: cur }, 'COST / VEHICLE': { value: money(xcd(t.cost) / Math.max(1, ready.length)), note: cur + ' · average' }, 'COST / KM': { value: km ? money(xcd(t.cost) / km, 2) : '—', note: cur + ' · estimated km' } } as any)[k.label] }));
  }

  // ── Organisation ──
  if (live.role === 'orgrole') {
    const deps = d.departments as any[];
    const maxS = Math.max(1, ...deps.map((x) => Math.max(x.spend.amountMinor, x.budget.amountMinor)));
    o.departments = deps.map((x) => ({ name: x.name, spend: money(xcd(x.spend)), budget: money(xcd(x.budget)), w: Math.round((x.spend.amountMinor / maxS) * 100) + '%', budgetMark: Math.round((x.budget.amountMinor / maxS) * 100) + '%', c: x.overBudget ? '#C13B2E' : '#174C4F', kwh: Math.round(x.energyKwh).toLocaleString('en-GB').replace(/,/g, ' '), vehicles: String(x.vehicles), perKm: '—' }));
    const users = d.users as any[];
    o.orgUsers = users.map((u) => ({ name: u.display_name, email: '—', role: String(u.role).replace(/_/g, ' '), scope: u.site_ids ? `${u.site_ids.length} sites` : 'Whole organisation', spend: u.role === 'org_admin' ? 'TO BUDGET' : u.role === 'fleet_driver' ? 'FLEET ACCOUNT' : '—', last: u.mfa_enrolled ? 'MFA enrolled' : 'MFA not enrolled', pBg: u.role === 'org_admin' ? '#E7F0EE' : '#EEF1FE', pFg: u.role === 'org_admin' ? '#0E3336' : '#2B54D8' }));
    const sites = d.sites as any[];
    o.portfolio = sites.map((x) => { const conns = x.chargers.flatMap((c: any) => c.connectors); const bad = conns.filter((k: any) => k.status === 'faulted' || k.status === 'offline').length; const k = bad === conns.length ? ST.offline : bad ? ST.attention : ST.ready; return {
      site: x.name.replace(/^GoG · /, ''), parish: x.parish, dept: x.access === 'restricted' ? 'Fleet only' : 'Public + fleet', chargers: String(x.chargers.length), status: bad === conns.length ? 'OFFLINE' : bad ? 'DEGRADED' : 'ONLINE',
      energy: '—', uptime: '—', stBg: k[0], stDot: k[1], stFg: k[2], upColor: '#6B6E7A' }; });
    const conns = sites.flatMap((x) => x.chargers.flatMap((c: any) => c.connectors));
    o.portKpis = out.portKpis.map((k: any) => ({ ...k, ...({ SITES: { value: String(sites.length), note: `${new Set(sites.map((x) => x.parish)).size} parishes` }, CHARGERS: { value: String(sites.reduce((a, x) => a + x.chargers.length, 0)), note: 'registered' }, 'AVAILABLE NOW': { value: String(conns.filter((c: any) => c.status === 'available').length), note: `of ${conns.length} connectors` }, 'NEEDS ATTENTION': { value: String(conns.filter((c: any) => c.status === 'faulted' || c.status === 'offline').length), note: 'connectors' } } as any)[k.label] ?? { value: '—', note: 'not yet calculated from records' } }));
  }

  // ── Ministry ──
  if (live.role === 'ministry') {
    const n = d.national;
    const sites = (d.sites as any[]);
    const byParish = new Map<string, any>((n.byParish as any[]).map((p) => [p.parish, p]));
    const parishes = [...new Set(sites.map((x) => x.parish))];
    o.parishes = parishes.map((name) => { const ss = sites.filter((x) => x.parish === name && x.lifecycle === 'live'); const conns = ss.reduce((a, x) => a + x.chargers.reduce((b: number, c: any) => b + c.connectors.length, 0), 0); const p = byParish.get(name);
      return { name, sites: ss.length, connectors: conns, evs: '—', perEv: '—', w: '0%', c: '#9A9DA8', label: 'NO EV DATA', sessionsLabel: !p ? '0' : p.suppressed ? 'suppressed <5' : String(p.sessions), energyLabel: !p ? '—' : p.suppressed ? 'suppressed <5' : kwhS(p.energyKwh), supFg: p?.suppressed ? '#6B6E7A' : '#14151A' }; });
    o.natNetworks = (n.byNetwork as any[]).map((x) => ({ name: x.network === 'reap' ? 'REAP Charge' : x.network === 'green' ? 'Green Power' : x.network === 'gog' ? 'Government of Grenada' : x.network, sessionsLabel: x.suppressed ? 'suppressed <5' : String(x.sessions), energyLabel: x.suppressed ? 'suppressed <5' : kwhS(x.energyKwh), supFg: x.suppressed ? '#6B6E7A' : '#14151A' }));
    o.ratioNote = 'EVs per parish are not available to Tropos (no vehicle-registry feed). The ratio test is shown as NO EV DATA rather than estimated.';
    o.natKpis = out.natKpis.map((k: any) => ({ ...k, ...({ 'EVS REGISTERED': { value: String(n.adoption.tropoRegisteredEvs), note: 'on Tropos — not the national registry' }, 'PUBLIC SITES': { value: String(n.infrastructure.liveSites), note: `${n.infrastructure.connectors} connectors` }, 'ENERGY YTD': { value: kwhS(n.utilisation.energyKwh), note: 'metered at the charge point (synthetic)' }, 'CO₂ AVOIDED YTD': { value: (n.emissions.avoidedKgCo2 / 1000).toFixed(1) + ' t', note: `estimated · factor ${n.emissions.emissionFactorId} (to verify)` } } as any)[k.label] }));
  }

  // ── Site owner ──
  if (live.role === 'host') {
    const st = d.statement;
    const sites = st.sites as any[];
    const f2 = (m: any) => money(xcd(m), 2);
    o.hostSites = sites.map((x) => ({ name: x.name, meta: `${x.agreementRef} · ${x.hostSharePct}% of net`, util: pct(x.utilisation), net: f2(x.net), vat: f2(x.tax), gross: f2(x.gross), bg: 'transparent', font: '600 13.5px Archivo,sans-serif' }));
    const sum = (k: string) => ({ amountMinor: sites.reduce((a, x) => a + x[k].amountMinor, 0) });
    if (sites.length > 1) o.hostSites.push({ name: 'All hosted sites', meta: 'Period total', util: '—', net: f2(sum('net')), vat: f2(sum('tax')), gross: f2(sum('gross')), bg: '#FBFAF8', font: '600 14px Archivo,sans-serif' });
    const x0 = sites[0];
    if (x0) {
      o.hostKpis = [
        { label: 'ENERGY DELIVERED', value: kwhS(x0.energyKwh), note: 'this period, this site' }, { label: 'SESSIONS', value: String(x0.sessions), note: x0.name },
        { label: 'UTILISATION', value: pct(x0.utilisation), note: 'connector-hours in use' }, { label: 'UPTIME', value: '—', note: 'not reported to hosts yet' },
        { label: 'YOUR SHARE', value: `${cur} ${money(xcd(x0.hostShare))}`, note: `${x0.hostSharePct}% of net revenue` },
      ];
      o.hostShare = [
        { label: 'Gross charging revenue', note: 'All sessions at this site, VAT-inclusive', value: `${cur} ${money(xcd(x0.gross))}`, color: '#0E2E30', font: '600 14px Archivo,sans-serif', valueFont: "600 15px 'JetBrains Mono',monospace" },
        { label: 'VAT', note: 'Collected for the Inland Revenue Division', value: `− ${cur} ${money(xcd(x0.tax))}`, color: '#D8D5CF', font: '500 13.5px Archivo,sans-serif', valueFont: "500 14px 'JetBrains Mono',monospace" },
        { label: 'Net charging revenue', note: 'Ex-VAT', value: `${cur} ${money(xcd(x0.net))}`, color: '#D8D5CF', font: '500 13.5px Archivo,sans-serif', valueFont: "500 14px 'JetBrains Mono',monospace" },
        { label: `Host share · ${x0.hostSharePct}% of net`, note: `Per agreement ${x0.agreementRef}`, value: `${cur} ${money(xcd(x0.hostShare))}`, color: '#0E8F6E', font: '600 14px Archivo,sans-serif', valueFont: "600 16px 'JetBrains Mono',monospace" },
      ];
    }
    o.openStatement = async () => {
      try {
        const csv = await h.client.request<string>('GET', `/v1/reports/host-statement?format=csv&from=${String(st.period.from).slice(0, 10)}`);
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        const a = document.createElement('a'); a.href = url; a.download = `host-statement-${String(st.period.from).slice(0, 7)}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
        h.setState({ statementAt: hm(new Date().toISOString()) }); h.toast('Statement exported from Tropos Core (audited).');
      } catch (e) { fail(e); }
    };
  }

  // ── Admin ──
  if (live.role === 'admin') {
    o.orgs = (d.tenants as any[]).map((t) => ({ name: t.name, type: t.kind.replace('_', ' '), market: t.territory === 'GD' ? 'Grenada' : t.territory, sites: '—', chargers: '—', energy: '—', access: t.kind === 'platform' ? 'ADMIN' : 'READ-ONLY', dot: '#174C4F', aBg: t.kind === 'platform' ? '#E7F0EE' : '#F2F0EB', aFg: t.kind === 'platform' ? '#0E3336' : '#54576A' }));
    const hl = d.health;
    const row = (name: string, ok: boolean, note: string) => ({ name, state: ok ? 'OPERATIONAL' : 'DEGRADED', note, bg: ok ? '#E6F4F0' : '#FDF6E7', fg: ok ? '#0A6E55' : '#7A4E06' });
    o.services = [
      row('Tropos API', true, 'Responding (this page loaded from it)'),
      row('Database', true, `${hl.database === 'pg' ? 'PostgreSQL' : 'Embedded PGlite (development)'}`),
      row('CPMS / OCPP', hl.chargers.online === hl.chargers.total, `${hl.chargers.online} of ${hl.chargers.total} chargers reporting · ${hl.simulation ? 'SIMULATED adapter' : 'live'}`),
      row('Energy telemetry', !!hl.energyLatestInterval, `Latest interval ${dayHm(hl.energyLatestInterval)} · synthetic`),
      ...(hl.integrations as any[]).map((i) => row(`Adapter · ${i.adapter}`, true, `${i.count} connection(s) · ${i.status}`)),
    ];
  }
  // ── Audit (any role with audit.read) ──
  if (Array.isArray(d.audit) && d.audit.length) {
    const cat = (c: string) => c === 'data_access' ? 'data access' : c;
    const col: any = { money: ['#FDF1EF', '#8E2B20'], consent: ['#F1F3FE', '#2B54D8'], 'data access': ['#F1F3FE', '#2B54D8'], support: ['#FDF6E7', '#7A4E06'], auth: ['#E7F0EE', '#0E3336'], energy: ['#E6F4F0', '#0A6E55'] };
    const all = (d.audit as any[]).map((a) => { const c = cat(a.category); const [bg, fg] = col[c] ?? ['#F2F0EB', '#54576A']; return { time: dayHm(a.occurred_at), actor: a.actor_user_id ?? 'system', action: a.action, object: [a.target_type, a.target_id].filter(Boolean).join(' '), orgName: a.tenant_id ?? '—', cat: c.toUpperCase(), catKey: c, bg, fg, corr: a.correlation_id, corrShort: String(a.correlation_id).slice(0, 8) }; });
    const af = s.auditFilter || 'ALL';
    o.auditRows = af === 'ALL' ? all : all.filter((a) => a.catKey === af);
    o.auditCount = o.auditRows.length + (o.auditRows.length === 1 ? ' ENTRY' : ' ENTRIES');
  }

  // ── Energy flow (Coral Cove facility, last day, hourly) ──
  if (live.role === 'energy') {
    const site = d.site;
    const series = (site.series as any[]).filter((x) => x.complete);
    const last = series.at(-1);
    const sum = (k: string) => series.reduce((a, x) => a + (x[k] ?? 0), 0);
    if (last) {
      o.energyTiles = out.energyTiles.map((k: any) => ({ ...k, ...({ 'SOLAR NOW': { value: `${Math.round(last.generationKwh)} kW`, note: `${site.dcKwp} kWp · hour ending ${last.t.slice(11, 16)}` }, 'BATTERY SOC': { value: last.batterySocPct == null ? '—' : `${last.batterySocPct}%`, note: '200 kWh BESS' }, 'EV DEMAND': { value: '—', note: 'site meter does not separate EV load yet' }, 'BUILDING LOAD': { value: `${Math.round(last.consumptionKwh)} kW`, note: 'includes EV charging' }, GRID: { value: `${Math.round(last.gridImportKwh - last.gridExportKwh)} kW`, note: last.gridExportKwh > last.gridImportKwh ? 'exporting' : 'importing' } } as any)[k.label] }));
      const gen = sum('generationKwh'), exp = sum('gridExportKwh'), cons = sum('consumptionKwh'), imp = sum('gridImportKwh');
      const mx = Math.max(gen, cons, 1);
      o.energyFlow = [
        { label: 'Solar generated', value: kwhS(gen), w: Math.round((gen / mx) * 100) + '%', c: '#E3E52C' },
        { label: 'Solar used on site (incl. battery)', value: kwhS(gen - exp), w: Math.round(((gen - exp) / mx) * 100) + '%', c: '#8FB3B2' },
        { label: 'Exported to grid', value: kwhS(exp), w: Math.round((exp / mx) * 100) + '%', c: '#5E9A8E' },
        { label: 'Imported from grid', value: kwhS(imp), w: Math.round((imp / mx) * 100) + '%', c: '#C9C6BE' },
      ];
    }
  }

  // Screens still showing design samples say so.
  o.sampleNotice = CONNECTED_VIEWS.has(s.view) ? '' : 'Design sample — this screen is not yet connected to Tropos Core. Figures are illustrative.';
  return o;
}
