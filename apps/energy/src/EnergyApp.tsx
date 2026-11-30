// Tropos Energy — application logic.
// Ported from the Claude Design source (design/claude-design-2026-11-30/Tropos Energy.dc.html).
// The design computed its figures from an in-page synthetic series; here every figure comes
// from Tropos Core (`/v1/energy/...`), keeping the design's labels, provenance badges and layout.
// Phase 2 additions (asset register edits, work orders, client report, simulated ingestion)
// use the same card, pill and type styles as the design. See docs/14-energy.md.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createTroposClient, TroposApiError, type EnergySiteDetail, type Recommendations } from '@tropos/api-client';
import type { EnergySiteSummaryDto } from '@tropos/shared';
import { Template } from './Template';

const API = (import.meta.env.VITE_TROPOS_API_URL as string | undefined) ?? '/api';
const store = {
  get: () => { try { return sessionStorage.getItem('tropos.energy.token'); } catch { return null; } },
  set: (v: string | null) => { try { if (v) sessionStorage.setItem('tropos.energy.token', v); else sessionStorage.removeItem('tropos.energy.token'); } catch { /* storage unavailable */ } },
};

// Synthetic development accounts only (example.invalid). Real sign-in uses the managed identity provider.
export const ACCOUNTS = [
  { email: 'energy.manager@example.invalid', label: 'REAP asset manager', note: 'All REAP-managed client portfolios', scope: 'all sites' },
  { email: 'host@example.invalid', label: 'Coral Cove Resort (fictional)', note: 'Solar + battery + EV charging host', scope: '1 site' },
  { email: 'facilities@example.invalid', label: 'Harbour Foods facilities (fictional)', note: 'Single C&I site', scope: '1 site' },
  { email: 'technician@example.invalid', label: 'REAP O&M technician', note: 'Granted one site only', scope: '1 site · limited' },
];

const P = {
  measured: { bg: '#E6F4F0', fg: '#0A6E55', label: 'MEASURED', title: 'Read directly from a meter or device (synthetic here)' },
  reported: { bg: '#EEF1FE', fg: '#2B54D8', label: 'REPORTED', title: 'Supplied by a vendor platform or a person' },
  calculated: { bg: '#F3F1EC', fg: '#54576A', label: 'CALCULATED', title: 'Derived from measured or reported inputs' },
  estimated: { bg: '#FDF6E7', fg: '#7A4E06', label: 'ESTIMATED', title: 'Model or assumption based' },
  unavailable: { bg: '#F3F1EC', fg: '#6B6E7A', label: 'NO DATA', title: 'Not available — shown as —' },
} as const;
type Src = keyof typeof P;

export const fmtKwh = (v: number | null | undefined) => (v == null ? '—' : v >= 10000 ? (v / 1000).toFixed(1) + ' MWh' : Math.round(v).toLocaleString('en-GB') + ' kWh');
export const pct = (v: number | null | undefined) => (v == null ? '—' : (v * 100).toFixed(1) + '%');
const tile = (label: string, value: string, src: Src, note = '', opts: Record<string, string> = {}) => {
  const p = P[src];
  return { label, value, note, src: p.label, srcTitle: p.title, pBg: p.bg, pFg: p.fg, fg: src === 'unavailable' ? '#6B6E7A' : '#14151A', size: '26px', ...opts };
};
const KIND: Record<string, string> = { pv_array: 'PV array', inverter: 'Inverter', battery: 'Battery', meter: 'Meter', ev_charger: 'EV charger', gateway: 'Gateway', irradiance_sensor: 'Irradiance sensor' };
const WO_KIND: Record<string, string> = { corrective: 'corrective', preventive: 'preventive', inspection: 'inspection', thermal_drone: 'thermal drone', power_quality: 'power quality', commissioning: 'commissioning' };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function status(s: EnergySiteSummaryDto) {
  if (s.lifecycle === 'planned') return { status: 'PLANNED · NO TELEMETRY', stBg: '#EEF1FE', stFg: '#2B54D8' };
  const u = s.underperformance;
  if (!u) return { status: 'NO DATA', stBg: '#F3F1EC', stFg: '#6B6E7A' };
  const label = u.severity === 'none' ? 'ON TRACK' : u.severity === 'watch' ? 'WATCH' : 'INVESTIGATE';
  const c = u.severity === 'none' ? ['#E6F4F0', '#0A6E55'] : u.severity === 'watch' ? ['#FDF6E7', '#7A4E06'] : ['#FDF1EF', '#8E2B20'];
  return { status: `${label} · ${pct(u.ratio)}`, stBg: c[0]!, stFg: c[1]! };
}

type Route = { name: 'portfolio' } | { name: 'site'; id: string };
const parseRoute = (): Route => { const m = location.hash.match(/^#\/site\/([a-z0-9_]+)$/); return m ? { name: 'site', id: m[1]! } : { name: 'portfolio' }; };
const errText = (e: unknown) => (e instanceof TroposApiError ? `${e.status === 404 ? 'Not found or not shared with your account.' : e.message}${e.correlationId ? ` (ref ${e.correlationId.slice(0, 8)})` : ''}` : 'Tropos Core could not be reached.');

function useLoad<T>(fn: (() => Promise<T>) | null, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: !!fn });
  const run = useCallback(() => {
    if (!fn) return;
    setState((s) => ({ ...s, loading: true }));
    fn().then((data) => setState({ data, loading: false })).catch((e) => setState({ loading: false, error: errText(e) }));
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(run, [run]);
  return { ...state, reload: run };
}

export function EnergyApp() {
  const [token, setToken] = useState<string | null>(store.get());
  const [me, setMe] = useState<{ name: string; roles: string; permissions: string[] } | null>(null);
  const [route, setRoute] = useState<Route>(parseRoute());
  const [ui, setUi] = useState<{ asTable: boolean; dayIx: number | null; busy: string; toast: { msg: string; tone: string } | null; form: string | null }>({ asTable: false, dayIx: null, busy: '', toast: null, form: null });
  const [draft, setDraft] = useState<Record<string, string>>({});
  const client = useMemo(() => createTroposClient({ baseUrl: API, getToken: () => token, timeoutMs: 20_000 }), [token]);

  useEffect(() => { const f = () => { setRoute(parseRoute()); setUi((u) => ({ ...u, dayIx: null, asTable: false, form: null })); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => {
    if (!token) { setMe(null); return; }
    client.me().then((m) => setMe({ name: m.user.displayName, roles: [...new Set(m.memberships.map((x) => x.role))].join(', '), permissions: m.permissions }))
      .catch(() => { store.set(null); setToken(null); });
  }, [token, client]);

  const portfolio = useLoad(token ? () => client.energySites() : null, [token]);
  const siteId = route.name === 'site' ? route.id : null;
  const site = useLoad<EnergySiteDetail>(token && siteId ? () => client.energySite(siteId) : null, [token, siteId]);
  const rec = useLoad<Recommendations | null>(token && siteId ? () => client.recommendations(siteId).catch(() => null) : null, [token, siteId]);
  const devices = useLoad<{ data: any[] }>(token && siteId ? () => client.request('GET', `/v1/energy/devices?energySiteId=${siteId}`) : null, [token, siteId]);
  const adapters = useLoad<{ data: any[] }>(token ? () => client.request('GET', '/v1/integrations/adapters') : null, [token]);
  const raw = useLoad<{ data: any[] }>(token && siteId ? () => client.request('GET', `/v1/integrations/raw?energySiteId=${siteId}`).catch(() => ({ data: [] })) : null, [token, siteId]);

  const can = (perm: string) => !!me?.permissions.includes(perm);
  const toast = (msg: string, tone = 'ok') => { setUi((u) => ({ ...u, toast: { msg, tone } })); setTimeout(() => setUi((u) => (u.toast?.msg === msg ? { ...u, toast: null } : u)), 5000); };
  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setUi((u) => ({ ...u, busy: key }));
    try { await fn(); toast(ok); site.reload(); devices.reload(); raw.reload(); portfolio.reload(); setUi((u) => ({ ...u, form: null })); setDraft({}); }
    catch (e) { toast(errText(e), 'warn'); }
    finally { setUi((u) => ({ ...u, busy: '' })); }
  };

  const signIn = async (email: string) => {
    try { const r = await createTroposClient({ baseUrl: API }).devLogin(email); store.set(r.token); setToken(r.token); location.hash = ''; }
    catch (e) { toast(errText(e), 'warn'); }
  };
  const signOut = () => { store.set(null); setToken(null); location.hash = ''; };

  // ── portfolio ──
  const sites = portfolio.data?.data ?? [];
  const pf = portfolio.data?.portfolio;
  const operating = sites.filter((s) => s.lifecycle !== 'planned');
  const money = sites.some((s) => s.estimatedSavings != null) || sites.length === 0;
  const portfolioTiles = pf ? [
    tile('GENERATION', fmtKwh(pf.generationKwh), 'measured', 'Synthetic meter data'),
    tile('AVOIDED CO₂', (pf.avoidedKgCo2 / 1000).toFixed(1) + ' t', 'estimated', 'Grid factor 0.634 kg/kWh — gd-grid-cm-2014, to verify'),
    money && pf.estimatedSavings ? tile('EST. SAVINGS', 'EC$ ' + Math.round(pf.estimatedSavings.amountMinor / 100).toLocaleString('en-GB').replace(/,/g, ' '), 'estimated', 'Placeholder tariffs')
      : tile('EST. SAVINGS', '—', 'unavailable', 'Financial figures are not shared with your role'),
    tile('OPEN ALARMS', String(pf.openAlarms), 'reported', pf.openAlarms ? 'Across your sites' : 'None open'),
  ] : [];
  const siteRows = sites.map((s) => {
    const planned = s.lifecycle === 'planned';
    return {
      name: s.name, meta: `${s.portfolio} · ${s.segment}${s.chargingSiteId ? ' · EV charging on site' : ''}${planned ? ' · planned, not yet commissioned' : ''}`,
      kwp: s.dcKwp.toFixed(1), gen: planned ? '—' : fmtKwh(s.generationKwh), yield: planned || s.specificYield == null ? '—' : s.specificYield.toFixed(1),
      pr: pct(s.performanceRatio), selfSuff: planned ? '—' : pct(s.selfSufficiency), data: planned ? '—' : pct(s.dataCompleteness),
      alarms: s.openAlarms ? `${s.openAlarms} alarm${s.openAlarms === 1 ? '' : 's'}` : '0', alBg: s.openAlarms ? '#FDF1EF' : '#F3F1EC', alFg: s.openAlarms ? '#8E2B20' : '#6B6E7A',
      open: () => { location.hash = `#/site/${s.id}`; }, ...status(s),
    };
  });

  // ── site detail ──
  const d = site.data;
  const isPlanned = d?.lifecycle === 'planned';
  let siteTiles: any[] = [], days: any[] = [], ticks: any[] = [], readout = { date: '', gen: '', con: '', state: '' }, chartLabel = '';
  if (d) {
    siteTiles = [
      isPlanned ? tile('GENERATION (30 D)', '—', 'unavailable', 'Planned facility — no telemetry until commissioning') : tile('GENERATION (30 D)', fmtKwh(d.generationKwh), 'measured', `Expected ${fmtKwh(d.expectedKwh)} (estimated)`),
      d.performanceRatio == null ? tile('PERFORMANCE RATIO', '—', 'unavailable', isPlanned ? 'Not commissioned' : 'No irradiance sensor on site') : tile('PERFORMANCE RATIO', pct(d.performanceRatio), 'calculated', 'IEC 61724-1 simplified'),
      tile('SELF-CONSUMPTION', pct(isPlanned ? null : d.selfConsumption), isPlanned || d.selfConsumption == null ? 'unavailable' : 'calculated', 'Share of generation used on site'),
      tile('SELF-SUFFICIENCY', pct(isPlanned ? null : d.selfSufficiency), isPlanned || d.selfSufficiency == null ? 'unavailable' : 'calculated', 'Share of load met without the grid'),
      isPlanned ? tile('GRID IMPORT / EXPORT', '—', 'unavailable', 'No interface meter data yet', { size: '18px' }) : tile('GRID IMPORT / EXPORT', `${fmtKwh(d.gridImportKwh)} / ${fmtKwh(d.gridExportKwh)}`, 'measured', 'Site interface meter', { size: '18px' }),
      tile('DATA COMPLETENESS', isPlanned ? '—' : pct(d.dataCompleteness), isPlanned ? 'unavailable' : 'calculated', 'Share of expected 15-min intervals'),
    ];
    const series = d.series;
    if (series.length) {
      const max = Math.max(1, ...series.map((x) => Math.max(x.generationKwh, x.consumptionKwh)));
      const rawStep = max / 4, mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
      const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= rawStep)!;
      const nTicks = Math.ceil(max / step), nice = step * nTicks;
      for (let i = 0; i <= nTicks; i++) { const v = i * step; ticks.push({ pos: (i / nTicks) * 100 + '%', label: v >= 1000 ? v / 1000 + 'k' : String(Math.round(v * 10) / 10) }); }
      const sel = ui.dayIx == null ? series.length - 1 : Math.min(ui.dayIx, series.length - 1);
      days = series.map((x, i) => {
        const dt = new Date(x.t.slice(0, 10) + 'T12:00:00Z');
        const label = `${dt.getUTCDate()} ${MON[dt.getUTCMonth()]}`;
        return {
          iso: x.t.slice(0, 10), label, genH: ((x.generationKwh / nice) * 100).toFixed(1) + '%', conH: ((x.consumptionKwh / nice) * 100).toFixed(1) + '%',
          tick: i % 5 === 4 || i === 0 ? label : '', mark: x.complete ? '' : '◌',
          aria: `${label}: generation ${x.generationKwh.toFixed(1)} kWh, consumption ${x.consumptionKwh.toFixed(1)} kWh${x.complete ? '' : ', incomplete day'}`,
          pressed: i === sel ? 'true' : 'false', bg: i === sel ? '#F3F1EC' : 'transparent', pick: () => setUi((u) => (u.dayIx === i ? u : { ...u, dayIx: i })),
          genLabel: x.generationKwh.toFixed(1) + ' kWh', conLabel: x.consumptionKwh.toFixed(1) + ' kWh',
          dataLabel: x.complete ? 'complete' : 'gaps · some 15-min intervals missing', dataFg: x.complete ? '#54576A' : '#7A4E06',
        };
      });
      const sx = series[sel]!;
      readout = { date: sx.t.slice(0, 10), gen: sx.generationKwh.toFixed(1) + ' kWh', con: sx.consumptionKwh.toFixed(1) + ' kWh', state: sx.complete ? 'complete day' : '◌ incomplete day — some intervals missing' };
      chartLabel = `Daily generation and consumption, last ${series.length} days. Generation ${fmtKwh(d.generationKwh)}, consumption ${fmtKwh(d.consumptionKwh)}. Use Show table for values.`;
    } else {
      chartLabel = isPlanned ? 'No data: this facility is planned and has no telemetry yet.' : 'No intervals received in this period.';
    }
  }
  const writeEnergy = can('energy.write');
  const writeWo = can('workorders.write');
  const devStyle: Record<string, [string, string]> = { SIMULATED: ['#FDF6E7', '#7A4E06'], 'NO TELEMETRY': ['#F3F1EC', '#6B6E7A'], CONNECTED: ['#E6F4F0', '#0A6E55'], FAULTED: ['#FDF1EF', '#8E2B20'], MAINTENANCE: ['#EEF1FE', '#2B54D8'], PLANNED: ['#EEF1FE', '#2B54D8'] };
  const devList = (devices.data?.data ?? []).map((x) => {
    const integ = d?.integrations.find((i) => i.deviceId === x.id)?.assessment;
    const st = isPlanned ? 'PLANNED' : x.status === 'faulted' ? 'FAULTED' : x.status === 'maintenance' ? 'MAINTENANCE' : x.adapter === 'none' ? 'NO TELEMETRY' : 'SIMULATED';
    const w = x.warrantyState === 'unknown' ? 'warranty unknown' : `warranty ${x.warrantyState} · ${x.warrantyUntil}`;
    return {
      id: x.id, kind: KIND[x.kind] ?? x.kind, make: x.manufacturer, model: x.model, status: st, bg: devStyle[st]![0], fg: devStyle[st]![1],
      route: integ ? `${integ.paths.join(' or ')} · vendor access: ${integ.status === 'verify' ? 'to verify' : integ.status}` : 'No telemetry path — nameplate data only',
      extra: `${x.serial ? 'S/N ' + x.serial + ' · ' : ''}${w}`, warnFg: x.warrantyState === 'expired' ? '#8E2B20' : x.warrantyState === 'expiring' ? '#7A4E06' : '#6B6E7A',
      canEdit: writeEnergy && !isPlanned,
      toggleLabel: x.status === 'faulted' ? 'Mark in service' : 'Mark faulted',
      toggle: () => act('dev-' + x.id, () => client.request('POST', `/v1/energy/devices/${x.id}/update`, { status: x.status === 'faulted' ? 'in_service' : 'faulted' }), `${KIND[x.kind] ?? x.kind} ${x.model} updated.`),
      raiseWo: () => { setDraft({ woKind: 'corrective', woTitle: `Investigate ${x.manufacturer} ${x.model}`, woDevice: x.id }); setUi((u) => ({ ...u, form: 'wo' })); },
    };
  });
  const alarms = (d?.alarms ?? []).map((a) => ({ severity: a.severity, message: a.message, meta: `${a.raisedAt?.slice(0, 10)} · ${a.clearedAt ? 'cleared ' + a.clearedAt.slice(0, 10) : 'open'} · ${a.source}`, open: !a.clearedAt, dot: a.clearedAt ? '#9A9DA8' : '#C13B2E' }));
  const woStyle: Record<string, [string, string]> = { done: ['#E6F4F0', '#0A6E55'], scheduled: ['#EEF1FE', '#2B54D8'], in_progress: ['#FDF6E7', '#7A4E06'], cancelled: ['#F3F1EC', '#6B6E7A'], open: ['#F3F1EC', '#54576A'] };
  const workOrders = (d?.workOrders ?? []).map((w) => {
    const dev = devList.find((x) => x.id === w.deviceId);
    const next = w.state === 'open' ? 'scheduled' : w.state === 'scheduled' ? 'in_progress' : w.state === 'in_progress' ? 'done' : null;
    const st = woStyle[w.state] ?? woStyle.open!;
    return {
      id: w.id, title: w.title, state: w.state.replace('_', ' ').toUpperCase(), bg: st[0], fg: st[1],
      meta: `${WO_KIND[w.kind] ?? w.kind}${dev ? ' · ' + dev.make + ' ' + dev.model : ''}${w.dueOn ? ' · due ' + w.dueOn : ''}${w.completedAt ? ' · closed ' + w.completedAt.slice(0, 10) : ''}`,
      findings: w.findings ?? '',
      canAdvance: writeWo && !!next, nextLabel: next === 'done' ? 'Close with findings' : next === 'in_progress' ? 'Start work' : 'Schedule',
      advance: () => {
        if (next === 'done') { setDraft({ findingsFor: w.id, findings: '' }); setUi((u) => ({ ...u, form: 'findings' })); return; }
        if (next) act('wo-' + w.id, () => client.request('POST', `/v1/work-orders/${w.id}/state`, { state: next }), `Work order moved to ${next.replace('_', ' ')}.`);
      },
    };
  });
  const recData = rec.data && rec.data.recommendations.length ? rec.data : null;
  const r0 = recData?.recommendations[0];

  const download = async (format: 'html' | 'csv') => {
    if (!d) return;
    setUi((u) => ({ ...u, busy: 'report-' + format }));
    try {
      const body = await client.request<string>('GET', `/v1/energy/sites/${d.id}/report?format=${format}`);
      const blob = new Blob([body], { type: format === 'csv' ? 'text/csv;charset=utf-8' : 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      if (format === 'html') window.open(url, '_blank', 'noopener');
      else { const a = document.createElement('a'); a.href = url; a.download = `${d.id}-report.csv`; document.body.appendChild(a); a.click(); a.remove(); }
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      toast(format === 'html' ? 'Report opened in a new tab — use Print → Save as PDF.' : 'CSV downloaded (formula-safe).');
    } catch (e) { toast(errText(e), 'warn'); }
    finally { setUi((u) => ({ ...u, busy: '' })); }
  };

  const ingestAdapters = (adapters.data?.data ?? []).map((a) => ({ key: a.key, label: `${a.vendor} · ${a.path}` }));
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const rawRows = (raw.data?.data ?? []).slice(0, 6).map((r: any) => ({
    label: `${r.adapter} · ${r.sourceRef ?? ''}`, meta: `${(r.receivedAt ?? '').slice(0, 16).replace('T', ' ')} UTC · ${r.normalisedRows ?? 0} intervals${r.error ? ' · rejected: ' + r.error : ''}`,
    bg: r.error ? '#FDF1EF' : '#E6F4F0', fg: r.error ? '#8E2B20' : '#0A6E55', state: r.error ? 'REJECTED' : 'NORMALISED',
  }));

  const set = (k: string) => (e: { target: { value: string } }) => setDraft((x) => ({ ...x, [k]: e.target.value }));
  const signedIn = !!token && !!me;
  const v = {
    signedIn, isSignin: !token, isPortfolio: !!token && !siteId, isSite: !!token && !!siteId && !!d,
    accounts: ACCOUNTS.map((a) => ({ ...a, pick: () => signIn(a.email) })),
    userLine: me ? `${me.name} · ${me.roles}` : '',
    signOut,
    portfolioSub: pf ? `Last 30 days · ${operating.length} operating site${operating.length === 1 ? '' : 's'}${sites.length > operating.length ? ` + ${sites.length - operating.length} planned` : ''} · ${pf.dcKwp.toFixed(1)} kWp DC` : '',
    portfolioTiles, siteRows,
    backToPortfolio: () => { location.hash = ''; },
    site: d ? { name: d.name, sub: `${d.portfolio} · ${d.segment} · ${d.parish} · ${d.dcKwp.toFixed(1)} kWp${isPlanned ? ` · planned${d.commissionedOn ? ', target commissioning ' + d.commissionedOn : ', not yet commissioned'}` : d.commissionedOn ? ' · commissioned ' + d.commissionedOn : ''} · times in ${d.timezone}` } : { name: '', sub: '' },
    siteTiles, days, ticks, readout, chartLabel,
    showChart: !ui.asTable && days.length > 0, showTable: ui.asTable && days.length > 0,
    tableLabel: ui.asTable ? 'Show chart' : 'Show table', tablePressed: ui.asTable ? 'true' : 'false',
    toggleTable: () => setUi((u) => ({ ...u, asTable: !u.asTable })),
    devices: devList, alarms, workOrders, noAlarms: alarms.length === 0, noWorkOrders: workOrders.length === 0,
    hasRec: !!r0, rec: r0 ? { title: r0.title, rationale: r0.rationale, notice: `Decision support only. Tropos does not control inverters, batteries or chargers${recData?.chargingSiteId ? ` (linked charging site: ${recData.chargingSiteId})` : ''}.` } : { title: '', rationale: '', notice: '' },

    // Phase 2
    loading: (!!token && portfolio.loading && !portfolio.data) || (!!siteId && site.loading && !site.data),
    error: portfolio.error ?? site.error ?? '',
    retry: () => { portfolio.reload(); site.reload(); },
    toast: ui.toast, toastDot: ui.toast?.tone === 'warn' ? '#E8A93B' : '#3FC59A',
    busy: ui.busy,
    canWriteEnergy: writeEnergy && !!d, canWriteWo: writeWo && !!d,
    form: ui.form, draft,
    openForm: (f: string) => () => { setDraft(f === 'device' ? { kind: 'inverter', adapter: 'none' } : f === 'wo' ? { woKind: 'inspection' } : {}); setUi((u) => ({ ...u, form: u.form === f ? null : f })); },
    closeForm: () => setUi((u) => ({ ...u, form: null })),
    set,
    deviceKinds: Object.entries(KIND).map(([value, label]) => ({ value, label })),
    woKinds: Object.entries(WO_KIND).map(([value, label]) => ({ value, label })),
    adapterOptions: [{ key: 'none', label: 'No telemetry (nameplate only)' }, ...ingestAdapters],
    ingestAdapters,
    submitDevice: () => act('device', () => client.request('POST', `/v1/energy/sites/${d!.id}/devices`, {
      kind: draft.kind ?? 'inverter', manufacturer: (draft.manufacturer ?? '').trim(), model: (draft.model ?? '').trim(), serial: (draft.serial ?? '').trim(),
      adapter: draft.adapter ?? 'none', ...(draft.ratedKw ? { ratedKw: Number(draft.ratedKw) } : {}), ...(draft.warrantyUntil ? { warrantyUntil: draft.warrantyUntil } : {}),
    }), 'Equipment added to the asset register.'),
    submitWo: () => act('wo', () => client.request('POST', '/v1/work-orders', {
      energySiteId: d!.id, kind: draft.woKind ?? 'inspection', title: (draft.woTitle ?? '').trim(), ...(draft.woDue ? { dueOn: draft.woDue } : {}), ...(draft.woDevice ? { deviceId: draft.woDevice } : {}),
    }), 'Work order raised.'),
    submitFindings: () => act('wo-' + draft.findingsFor, () => client.request('POST', `/v1/work-orders/${draft.findingsFor}/state`, { state: 'done', findings: (draft.findings ?? '').trim() }), 'Work order closed with findings. Linked alarm cleared and equipment returned to service.'),
    findingsTitle: workOrders.find((w) => w.id === draft.findingsFor)?.title ?? '',
    downloadHtml: () => download('html'), downloadCsv: () => download('csv'),
    simulate: () => act('ingest', async () => {
      const r: any = await client.request('POST', `/v1/integrations/${draft.ingestAdapter ?? ingestAdapters[0]?.key}/simulate`, { energySiteId: d!.id, date: draft.ingestDate || yesterday });
      if (r.duplicate) throw new TroposApiError(409, 'conflict', 'That payload was already received (duplicate, ignored).');
    }, 'Simulated vendor payload received, stored raw and normalised to 15-minute intervals.'),
    ingestDate: draft.ingestDate || yesterday,
    rawRows, noRaw: rawRows.length === 0,
    isPlanned: !!isPlanned,
  };
  return <Template v={v} />;
}

export type EnergyVals = Parameters<typeof Template>[0]['v'];
