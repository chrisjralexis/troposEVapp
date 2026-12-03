// Tropos Transition — Energy Transition & Climate Intelligence (Phase 6 WS8 MVP).
// Every figure comes from /v1/transition and is computed from PUBLISHED data with its numerator, denominator,
// method and input status. Unavailable values show "—" with the reason. Synthetic data is labelled on every page.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { beginSignIn, completeSignIn, createBffSessionHolder, createTroposClient, TroposApiError, type KeyValueStore, type OidcSettings } from '@tropos/api-client';
import { MixChart, TrendChart } from './charts';

const API = (import.meta.env.VITE_TROPOS_API_URL as string | undefined) ?? '/api';
const kv: KeyValueStore = {
  get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* ignore */ } },
};
const holder = createBffSessionHolder('');
const store = {
  get: () => { try { return sessionStorage.getItem('tropos.transition.token'); } catch { return null; } },
  set: (v: string | null) => { try { if (v) sessionStorage.setItem('tropos.transition.token', v); else sessionStorage.removeItem('tropos.transition.token'); } catch { /* unavailable */ } },
};

// Synthetic development accounts only (example.invalid); real sign-in is the managed identity provider.
export const ACCOUNTS = [
  { email: 'transition.publisher@example.invalid', label: 'Ministry energy director (synthetic)', note: 'Grenada · publisher' },
  { email: 'transition.reviewer@example.invalid', label: 'Regulator analyst (synthetic)', note: 'Grenada · reviewer' },
  { email: 'transition.contributor@example.invalid', label: 'Utility data officer (synthetic)', note: 'Grenada · contributor' },
  { email: 'transition.viewer@example.invalid', label: 'Statistics officer (synthetic)', note: 'Grenada · viewer' },
  { email: 'transition.islanda@example.invalid', label: 'Island A energy officer (fictional)', note: 'Synthetic Island A · all roles' },
  { email: 'transition.regional@example.invalid', label: 'Regional analyst (synthetic)', note: 'CARICOM comparison only' },
];

type Section = 'dashboard' | 'register' | 'ndc' | 'submissions' | 'review' | 'methodology' | 'reports' | 'regional';
const SECTIONS: [Section, string][] = [['dashboard', 'Country dashboard'], ['register', 'Project register'], ['ndc', 'NDC tracker'], ['submissions', 'Data submissions'], ['review', 'Review queue'],
  ['methodology', 'Methodology'], ['reports', 'Reports'], ['regional', 'Regional comparison']];
const parse = (): { section: Section; code: string | null } => {
  const m = /^#\/(\w+)(?:\/([A-Z]{2}))?/.exec(location.hash);
  const s = (m?.[1] ?? 'dashboard') as Section;
  return { section: SECTIONS.some(([k]) => k === s) ? s : 'dashboard', code: m?.[2] ?? null };
};
const errText = (e: unknown) => (e instanceof TroposApiError ? `${e.status === 404 ? 'Not found or not shared with your account.' : e.message}${e.correlationId ? ` (ref ${e.correlationId.slice(0, 8)})` : ''}` : 'Tropos Core could not be reached.');
const n = (v: number | null | undefined, unit = '') => (v == null ? '—' : `${v.toLocaleString('en-GB')}${unit ? ` ${unit}` : ''}`);

type Me = { jurisdictions: { code: string; name: string; agency: string; agencyId: string; roles: string[]; regionalOptIn: boolean }[]; regional: boolean; methods: any[]; synthetic: boolean; disclaimer: string };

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

export function TransitionApp() {
  const [token, setToken] = useState<string | null>(store.get());
  const [auth, setAuth] = useState<{ mode: 'dev' | 'oidc' | null; oidc: OidcSettings | null; error: string }>({ mode: null, oidc: null, error: '' });
  const [route, setRoute] = useState(parse());
  const [toast, setToast] = useState<{ msg: string; tone: 'ok' | 'warn' } | null>(null);
  useEffect(() => { const f = () => setRoute(parse()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => {
    (async () => {
      try {
        const meta: any = await createTroposClient({ baseUrl: API }).meta();
        const oidc = meta.authMode === 'oidc' && meta.auth?.clientId ? { issuer: meta.auth.issuer, clientId: meta.auth.clientId, audience: meta.auth.audience, redirectUri: `${location.origin}/` } : null;
        let error = meta.authMode === 'oidc' && !oidc ? 'Sign-in is not configured (OIDC_CLIENT_ID missing on the API).' : '';
        if (oidc && new URLSearchParams(location.search).has('code')) {
          try { await holder.start(await completeSignIn(oidc, location.href, kv)); setToken(await holder.accessToken()); } catch (e) { error = e instanceof Error ? e.message : 'Sign-in failed'; }
          history.replaceState(null, '', '/');
        } else if (oidc) setToken(await holder.accessToken());
        setAuth({ mode: meta.authMode, oidc, error });
      } catch { setAuth({ mode: 'dev', oidc: null, error: '' }); }
    })();
  }, []);
  const client = useMemo(() => auth.mode === 'oidc'
    ? createTroposClient({ baseUrl: API, getToken: () => holder.accessToken(), onUnauthorized: async () => { const ok = await holder.refresh(); if (!ok) setToken(null); return ok; }, timeoutMs: 20_000 })
    : createTroposClient({ baseUrl: API, getToken: () => token, timeoutMs: 20_000 }), [token, auth.mode]);
  const signIn = async (email: string) => {
    if (auth.mode === 'oidc') { if (auth.oidc) location.assign(await beginSignIn(auth.oidc, kv)); return; }
    try { const r = await createTroposClient({ baseUrl: API }).devLogin(email); store.set(r.token); setToken(r.token); } catch (e) { setToast({ msg: errText(e), tone: 'warn' }); }
  };
  useEffect(() => { // Experience Centre deep link (development sign-in only): /?as=<synthetic account>
    if (auth.mode !== 'dev') return;
    const as = new URLSearchParams(location.search).get('as');
    if (as && ACCOUNTS.some((a) => a.email === as)) { history.replaceState(null, '', '/' + location.hash); void signIn(as); }
  }, [auth.mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const bearer = async () => (auth.mode === 'oidc' ? await holder.accessToken() : token);
  const signOut = async () => { if (auth.mode === 'oidc') await holder.clear(); store.set(null); setToken(null); location.hash = ''; };

  const me = useLoad<Me>(token ? () => client.request('GET', '/v1/transition/me') : null, [token, client]);
  const notify = (msg: string, tone: 'ok' | 'warn' = 'ok') => { setToast({ msg, tone }); setTimeout(() => setToast((t) => (t?.msg === msg ? null : t)), 6000); };

  if (!token) return <SignIn auth={auth} onSignIn={signIn} />;
  if (me.error) return <main className="tt-main"><div className="card"><h2>No Tropos Transition access</h2><p className="sub">{me.error}</p><button onClick={signOut}>Sign out</button></div></main>;
  if (!me.data) return <main className="tt-main"><p className="sub" role="status">Loading…</p></main>;
  const js = me.data.jurisdictions;
  const code = route.code && js.some((j) => j.code === route.code) ? route.code : js[0]?.code ?? null;
  const j = js.find((x) => x.code === code) ?? null;
  const roles = new Set(j?.roles ?? []);
  const visible = SECTIONS.filter(([k]) => (k === 'regional' ? true : !!j) && (k !== 'review' || roles.has('reviewer') || roles.has('publisher')) && (k !== 'submissions' || roles.size > 0));
  const section = visible.some(([k]) => k === route.section) ? route.section : visible[0]![0];
  const go = (s: Section, c = code) => { location.hash = `#/${s}${c ? `/${c}` : ''}`; };

  return (
    <>
      <header className="tt-bar">
        <div className="tt-brand"><b>Tropos Transition</b><span>Energy Transition &amp; Climate Intelligence</span></div>
        <div className="row">
          {js.length ? (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>Country
              <select value={code ?? ''} onChange={(e) => go(section, e.target.value)}>{js.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}</select>
            </label>
          ) : null}
          <span className="sub">{j ? `${j.agency} · ${j.roles.join(', ')}` : 'Regional analyst'}</span>
          <button onClick={signOut}>Sign out</button>
        </div>
      </header>
      <nav className="tt-nav" aria-label="Sections">
        {visible.map(([k, label]) => <a key={k} href={`#/${k}${code ? `/${code}` : ''}`} aria-current={k === section ? 'page' : undefined}>{label}</a>)}
      </nav>
      <main className="tt-main">
        {me.data.synthetic ? <div className="banner" role="note"><b>Synthetic demonstration data.</b> Nothing here was supplied by a government, utility or regulator. Grenada figures are invented; Islands A and B are fictional.</div> : null}
        {toast ? <div role="status" className={`banner`} style={toast.tone === 'ok' ? { background: 'var(--ok-bg)', color: 'var(--ok-fg)' } : undefined}>{toast.msg}</div> : null}
        {section === 'dashboard' && code ? <Dashboard client={client} code={code} /> : null}
        {section === 'register' && code ? <Register client={client} code={code} /> : null}
        {section === 'ndc' && code ? <Ndc client={client} code={code} /> : null}
        {section === 'submissions' && j ? <Submissions client={client} j={j} canSubmit={roles.has('contributor')} notify={notify} /> : null}
        {section === 'review' && code ? <Review client={client} code={code} roles={roles} notify={notify} /> : null}
        {section === 'methodology' ? <Methodology methods={me.data.methods} /> : null}
        {section === 'reports' && code ? <Reports client={client} code={code} bearer={bearer} /> : null}
        {section === 'regional' ? <Regional client={client} /> : null}
        <p className="sub" style={{ margin: 0 }}>{me.data.disclaimer}</p>
      </main>
    </>
  );
}

function SignIn({ auth, onSignIn }: { auth: { mode: 'dev' | 'oidc' | null; error: string }; onSignIn: (email: string) => void }) {
  return (
    <main className="tt-main" style={{ maxWidth: 720 }}>
      <div className="card">
        <div className="tt-brand"><b>Tropos Transition</b><span>Energy Transition &amp; Climate Intelligence</span></div>
        <p className="sub">For governments, utilities, regulators and regional institutions. Data is isolated by country and released only through review and approval.</p>
        {auth.error ? <p className="banner" role="alert">{auth.error}</p> : null}
        {auth.mode === 'oidc' ? <button className="primary" onClick={() => onSignIn('')}>Sign in</button> : (
          <>
            <h2 style={{ marginTop: 12 }}>Demonstration accounts (synthetic)</h2>
            <div style={{ display: 'grid', gap: 8 }}>{ACCOUNTS.map((a) => (
              <button key={a.email} onClick={() => onSignIn(a.email)} style={{ textAlign: 'left', padding: '10px 12px', minHeight: 52 }}><b>{a.label}</b><br /><span className="sub">{a.note}</span></button>
            ))}</div>
          </>
        )}
      </div>
    </main>
  );
}

type Client = ReturnType<typeof createTroposClient>;
const Status = ({ s }: { s: string | null }) => <span className={`pill ${s === 'simulated' || s === 'projected' ? 'warn' : s === 'verified' || s === 'measured' ? 'ok' : ''}`}>{(s ?? 'unavailable').toUpperCase()}</span>;
const Basis = ({ b }: { b?: { official: boolean; reasons: string[]; excludedSyntheticDatasets?: number } }) => (b ? (
  <div className="sub" role="note">{b.official ? 'Official release.' : <>Not an official statistic: {b.reasons.join(' ')}</>}{b.excludedSyntheticDatasets ? ` ${b.excludedSyntheticDatasets} synthetic dataset(s) excluded.` : ''}</div>) : null);

function Dashboard({ client, code }: { client: Client; code: string }) {
  const [period, setPeriod] = useState<string>('');
  const d = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/dashboard${period ? `?period=${period}` : ''}`), [code, period]);
  if (d.error) return <div className="card"><p className="sub">{d.error}</p></div>;
  if (!d.data) return <p className="sub" role="status">Loading…</p>;
  const x = d.data;
  const tile = (k: string, label: string) => {
    const i = x.indicators.find((v: any) => v.indicator === k);
    if (!i) return null;
    return (
      <div key={k} className="card tile">
        <div className="l">{label}</div>
        <div className="v">{i.value == null ? '—' : `${i.value.toLocaleString('en-GB')}${i.unit === '%' ? ' %' : ` ${i.unit}`}`}{i.secondary?.value != null ? <span className="sub"> / {i.secondary.value} {i.secondary.unit}</span> : null}</div>
        <div className="row" style={{ gap: 6 }}><Status s={i.inputStatus} /><span className="mono">{i.method}</span></div>
        <div className="sub" style={{ marginTop: 6 }}>{i.reason ? `Unavailable: ${i.reason}` : i.denominator != null ? `${n(i.numerator)} of ${n(i.denominator)}` : i.notes[0] ?? ''}</div>
      </div>
    );
  };
  const years = x.trend.map((t: any) => t.period);
  return (
    <>
      <section className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div><h2>National energy dashboard · {x.period ?? 'no published period'}</h2><div className="sub">Systems: {x.systems.map((s: any) => s.name).join(', ')}. Published data only.</div></div>
          <label>Year<select value={x.period ?? ''} onChange={(e) => setPeriod(e.target.value)}>{years.map((y: string) => <option key={y}>{y}</option>)}</select></label>
        </div>
        <Basis b={x.dataBasis} />
      </section>
      <div className="grid">
        {tile('re_generation_share', 'Renewable generation share')}{tile('re_capacity_share', 'Renewable capacity share')}{tile('fossil_generation_share', 'Fossil-fuel dependency')}
        {tile('electricity_demand', 'Electricity supply')}{tile('storage_capacity', 'Battery storage')}{tile('power_sector_co2', 'Power-sector CO₂ (estimate)')}{tile('ev_stock', 'Electric vehicles')}
      </div>
      {x.period ? <MixChart mix={x.generationMix} period={x.period} /> : null}
      <TrendChart trend={x.trend} />
      <section className="card"><h2>Reporting status</h2>
        <table><thead><tr><th>Dataset</th><th>Latest published period</th><th>Version</th><th>Data</th></tr></thead>
          <tbody>{x.reportingStatus.map((r: any) => <tr key={r.kind}><td>{r.kind}</td><td>{r.latestPublishedPeriod ?? '—'}</td><td>{r.version ?? '—'}</td><td>{r.synthetic == null ? '—' : r.synthetic ? <span className="pill warn">SYNTHETIC</span> : 'submitted'}</td></tr>)}</tbody></table>
      </section>
    </>
  );
}

function Register({ client, code }: { client: Client; code: string }) {
  const d = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/register`), [code]);
  if (!d.data) return <p className="sub" role="status">{d.error ?? 'Loading…'}</p>;
  const t = d.data.totals;
  return (
    <section className="card">
      <h2>National renewable energy register</h2><Basis b={d.data.dataBasis} />
      <div className="grid" style={{ margin: '12px 0' }}>
        <div className="card tile"><div className="l">Commissioned (operational)</div><div className="v">{n(t.commissioned.acMw, 'MW AC')}</div><div className="sub">{n(t.commissioned.dcMwp, 'MWp DC')} · storage {n(t.commissioned.storageMw, 'MW')} / {n(t.commissioned.storageMwh, 'MWh')}</div></div>
        <div className="card tile"><div className="l">Pipeline (planned, under construction)</div><div className="v">{n(t.pipeline.acMw, 'MW AC')}</div><div className="sub">{n(t.pipeline.dcMwp, 'MWp DC')} · storage {n(t.pipeline.storageMw, 'MW')} / {n(t.pipeline.storageMwh, 'MWh')}</div></div>
      </div>
      <p className="sub">{t.note}</p>
      <table><thead><tr><th>Project</th><th>System</th><th>Technology</th><th>Segment</th><th>Status</th><th className="num">MW AC</th><th className="num">MWp DC</th><th className="num">Storage MW / MWh</th><th>Year</th><th>Data</th></tr></thead>
        <tbody>{d.data.projects.map((p: any, i: number) => <tr key={i}><td>{p.name}</td><td>{p.systemId}</td><td>{p.technology}</td><td>{p.segment.replace(/_/g, ' ')}</td><td>{p.status.replace(/_/g, ' ')}</td><td className="num">{n(p.acMw)}</td><td className="num">{n(p.dcMwp)}</td><td className="num">{p.storageMw == null ? '—' : `${p.storageMw} / ${n(p.storageMwh)}`}</td><td>{p.commissionedYear ?? '—'}</td><td><Status s={p.dataStatus} /></td></tr>)}</tbody></table>
    </section>
  );
}

function Ndc({ client, code }: { client: Client; code: string }) {
  const d = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/ndc`), [code]);
  if (!d.data) return <p className="sub" role="status">{d.error ?? 'Loading…'}</p>;
  return (
    <section className="card">
      <h2>NDC tracker</h2><Basis b={d.data.dataBasis} />
      <p className="sub">Energy-sector indicators are shown against energy targets only. Economy-wide progress requires the national greenhouse-gas inventory and is never inferred here.</p>
      <table><thead><tr><th>Code</th><th>Target</th><th>Scope</th><th>Conditionality</th><th>Baseline → target</th><th>Current value</th><th>Implementation (reported)</th></tr></thead>
        <tbody>{d.data.targets.map((t: any) => (
          <tr key={t.code}><td className="mono">{t.code}</td><td>{t.description}<div className="sub">{t.ndcVersion} · {t.responsibleAgency ?? '—'}</div></td><td>{t.scope.replace(/_/g, ' ')}</td><td>{t.conditionality}</td>
            <td>{t.baselineYear ?? '—'} → {t.targetYear}{t.target ? `: ${t.target.value} ${t.target.unit}` : ''}</td>
            <td>{t.progress.assessed ? <><b>{n(t.progress.value)} {t.progress.unit}</b> <span className="sub">({t.progress.period})</span> <Status s={t.progress.inputStatus} /></> : <span className="sub">{t.progress.reason ?? t.progress.note}</span>}</td>
            <td>{t.implementationStatus.replace(/_/g, ' ')}</td></tr>))}</tbody></table>
    </section>
  );
}

const TEMPLATES: Record<string, string> = {
  generation: 'system_id,period,metric,technology,value,data_status,note\nGD-MAIN,2026,generation_mwh,diesel,,unavailable,\n',
  capacity: 'system_id,period,metric,technology,value,data_status,note\nGD-MAIN,2026,capacity_mw_ac,solar_utility,,unavailable,\n',
  ev: 'system_id,period,metric,technology,value,data_status,note\nGD-MAIN,2026,ev_stock,ev_bev,,unavailable,\n',
  projects: 'system_id,name,technology,segment,status,ac_mw,dc_mwp,storage_mw,storage_mwh,commissioned_year,data_status\n',
  ndc: 'ndc_version,code,scope,description,conditionality,baseline_year,target_year,indicator,target_value,unit,responsible_agency,implementation_status,evidence_ref\n',
};

function Submissions({ client, j, canSubmit, notify }: { client: Client; j: { code: string; agencyId: string; agency: string }; canSubmit: boolean; notify: (m: string, t?: 'ok' | 'warn') => void }) {
  const list = useLoad<any>(() => client.request('GET', `/v1/transition/submissions?jurisdiction=${j.code}`), [j.code]);
  const [f, setF] = useState({ kind: 'generation', period: String(new Date().getUTCFullYear()), title: '', sourceStatement: '', csv: TEMPLATES.generation!, synthetic: true });
  const [issues, setIssues] = useState<{ line: number; message: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true); setIssues(null);
    try { const r: any = await client.request('POST', '/v1/transition/submissions', { ...f, jurisdiction: j.code, agencyId: j.agencyId }); notify(`Submitted and validated (version ${r.version}, ${r.rows} rows). It now waits for review.`); list.reload(); }
    catch (e) { if (e instanceof TroposApiError && (e.details as any)?.issues) setIssues((e.details as any).issues); else notify(errText(e), 'warn'); }
    finally { setBusy(false); }
  };
  return (
    <>
      {canSubmit ? (
        <section className="card" aria-labelledby="sub-h">
          <h2 id="sub-h">New submission · {j.agency}</h2>
          <p className="sub">Upload a CSV. It is validated before anything is stored. Leave a value empty only with data_status <span className="mono">unavailable</span>: missing data is never zero. A correction is a new version.</p>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <label>Dataset<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value, csv: TEMPLATES[e.target.value]! })}>{Object.keys(TEMPLATES).map((k) => <option key={k}>{k}</option>)}</select></label>
            <label>Year<input value={f.period} onChange={(e) => setF({ ...f, period: e.target.value })} size={6} /></label>
            <label style={{ flex: 1, minWidth: 220 }}>Title<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
          </div>
          <label style={{ marginTop: 10 }}>Source of the data (who produced it, how)<input value={f.sourceStatement} onChange={(e) => setF({ ...f, sourceStatement: e.target.value })} /></label>
          <label style={{ marginTop: 10 }}>CSV<textarea className="mono" rows={8} value={f.csv} onChange={(e) => setF({ ...f, csv: e.target.value })} /></label>
          <label style={{ marginTop: 10, display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={f.synthetic} onChange={(e) => setF({ ...f, synthetic: e.target.checked })} /> This is synthetic test data</label>
          <div className="row" style={{ marginTop: 10 }}><button className="primary" disabled={busy || f.title.length < 5 || f.sourceStatement.length < 10} onClick={submit}>{busy ? 'Validating…' : 'Validate and submit'}</button></div>
          {issues ? <div role="alert" style={{ marginTop: 10 }}><b>Not stored: {issues.length} issue(s)</b><ul className="sub">{issues.slice(0, 30).map((i, k) => <li key={k}>Line {i.line}: {i.message}</li>)}</ul></div> : null}
        </section>
      ) : null}
      <DatasetTable client={client} rows={list.data?.data ?? []} title="Datasets" />
    </>
  );
}

function DatasetTable({ client, rows, title, actions }: { client: Client; rows: any[]; title: string; actions?: (d: any) => React.ReactNode }) {
  const [open, setOpen] = useState<string | null>(null);
  const detail = useLoad<any>(open ? () => client.request('GET', `/v1/transition/submissions/${open}`) : null, [open]);
  return (
    <section className="card"><h2>{title}</h2>
      {rows.length === 0 ? <p className="sub">Nothing here.</p> : (
        <table><thead><tr><th>Dataset</th><th>Kind</th><th>Year</th><th>Version</th><th>State</th><th>Data</th><th /></tr></thead>
          <tbody>{rows.map((d) => (
            <tr key={d.id}><td>{d.title}<div className="sub">{d.source}</div></td><td>{d.kind}</td><td>{d.period}</td><td>{d.version}</td><td><span className={`pill ${d.state === 'published' ? 'ok' : ''}`}>{d.state}</span></td>
              <td>{d.synthetic ? <span className="pill warn">SYNTHETIC</span> : 'submitted'}</td>
              <td className="row" style={{ border: 0 }}><button onClick={() => setOpen(open === d.id ? null : d.id)} aria-expanded={open === d.id}>{open === d.id ? 'Hide' : 'History'}</button>{actions?.(d)}</td></tr>))}</tbody></table>
      )}
      {open && detail.data ? (
        <div style={{ marginTop: 12 }}><b>Decision history</b>
          <ol className="sub">{detail.data.history.map((h: any, i: number) => <li key={i}>{h.to} · {h.role}{h.actorIsYou ? ' (you)' : ''} · {new Date(h.at).toLocaleString('en-GB')}{h.note ? ` — ${h.note}` : ''}</li>)}</ol>
          <div className="sub">{detail.data.rows.length} row(s) · methodology {detail.data.methodologyVersion}</div>
        </div>
      ) : null}
    </section>
  );
}

function Review({ client, code, roles, notify }: { client: Client; code: string; roles: Set<string>; notify: (m: string, t?: 'ok' | 'warn') => void }) {
  const list = useLoad<any>(() => client.request('GET', `/v1/transition/submissions?jurisdiction=${code}`), [code]);
  const queue = (list.data?.data ?? []).filter((d: any) => ['validated', 'reviewed', 'approved'].includes(d.state));
  const act = async (d: any, action: string) => {
    const note = action === 'return' ? prompt('Reason for returning this dataset to the contributor') ?? '' : undefined;
    if (action === 'return' && !note) return;
    if (action === 'publish' && !confirm(`Publish "${d.title}"? Published data cannot be changed; a later correction supersedes it.`)) return;
    try { await client.request('POST', `/v1/transition/submissions/${d.id}/decision`, { action, note }); notify(`${d.title}: ${action} recorded.`); list.reload(); } catch (e) { notify(errText(e), 'warn'); }
  };
  return (
    <>
      <p className="sub" style={{ margin: 0 }}>Separation of duties: you cannot decide on a dataset you submitted. Reviewers review or return; publishers approve, publish or return.</p>
      <DatasetTable client={client} rows={queue} title="Review queue" actions={(d) => (
        <>
          {roles.has('reviewer') && d.state === 'validated' ? <button onClick={() => act(d, 'review')}>Mark reviewed</button> : null}
          {roles.has('publisher') && d.state === 'reviewed' ? <button onClick={() => act(d, 'approve')}>Approve</button> : null}
          {roles.has('publisher') && d.state === 'approved' ? <button className="primary" onClick={() => act(d, 'publish')}>Publish</button> : null}
          {d.state !== 'approved' ? <button onClick={() => act(d, 'return')}>Return</button> : null}
        </>
      )} />
    </>
  );
}

function Methodology({ methods }: { methods: any[] }) {
  return (
    <section className="card"><h2>Indicator and methodology register</h2>
      <p className="sub">Every published figure cites one of these methods and its version. Status "draft" until the responsible national authority approves it.</p>
      <table><thead><tr><th>Indicator</th><th>Numerator</th><th>Denominator</th><th>Boundary and exclusions</th><th>Status</th></tr></thead>
        <tbody>{methods.map((m) => <tr key={m.indicator}><td><b>{m.name}</b><div className="mono">{m.indicator}@{m.version} · {m.unit}</div></td><td>{m.numerator}</td><td>{m.denominator ?? '—'}</td><td>{m.boundary}<ul className="sub">{m.exclusions.map((x: string) => <li key={x}>{x}</li>)}</ul></td><td><span className="pill warn">{m.status}</span></td></tr>)}</tbody></table>
    </section>
  );
}

function Reports({ client, code, bearer }: { client: Client; code: string; bearer: () => Promise<string | null> }) {
  const [period, setPeriod] = useState('2025');
  const r = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/report?period=${period}`), [code, period]);
  const download = async () => {
    const res = await fetch(`${API}/v1/transition/jurisdictions/${code}/report?period=${period}&format=csv`, { headers: { authorization: `Bearer ${(await bearer()) ?? ''}` } });
    if (!res.ok) return;
    const url = URL.createObjectURL(await res.blob()); const a = document.createElement('a'); a.href = url; a.download = `tropos-transition-${code}-${period}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  return (
    <section className="card"><h2>Annual energy report card</h2>
      <div className="row" style={{ alignItems: 'flex-end' }}><label>Year<input value={period} onChange={(e) => setPeriod(e.target.value)} size={6} /></label><button onClick={download}>Download CSV</button></div>
      {r.data ? (
        <>
          <Basis b={r.data.dataBasis} />
          <table style={{ marginTop: 10 }}><thead><tr><th>Indicator</th><th className="num">Value</th><th>Input</th><th>Method</th></tr></thead>
            <tbody>{r.data.indicators.map((i: any) => <tr key={i.indicator}><td>{i.name}{i.reason ? <div className="sub">Unavailable: {i.reason}</div> : null}</td><td className="num">{i.value == null ? '—' : `${i.value.toLocaleString('en-GB')} ${i.unit}`}</td><td><Status s={i.inputStatus} /></td><td className="mono">{i.method}</td></tr>)}</tbody></table>
          <h3 style={{ fontSize: 14 }}>Datasets and approvals (evidence package)</h3>
          <ul className="sub">{r.data.datasets.map((d: any) => <li key={d.id}>{d.title} · v{d.version} · {d.source} · {d.approvals.map((a: any) => `${a.step} by ${a.role}`).join(', ')}</li>)}</ul>
        </>
      ) : <p className="sub">{r.error ?? 'Loading…'}</p>}
    </section>
  );
}

function Regional({ client }: { client: Client }) {
  const [period, setPeriod] = useState('2025');
  const r = useLoad<any>(() => client.request('GET', `/v1/transition/regional?period=${period}`), [period]);
  const v = (x: any) => (x.value == null ? <span className="sub">— {x.reason ?? ''}</span> : <>{x.value.toLocaleString('en-GB')} {x.unit} <Status s={x.inputStatus} /></>);
  return (
    <section className="card"><h2>CARICOM regional comparison</h2>
      <div className="row" style={{ alignItems: 'flex-end' }}><label>Year<input value={period} onChange={(e) => setPeriod(e.target.value)} size={6} /></label></div>
      {r.data ? (
        <>
          <p className="sub">{r.data.note}</p><Basis b={r.data.dataBasis} />
          <table style={{ marginTop: 10 }}><thead><tr><th>Jurisdiction</th><th>Renewable generation share</th><th>Renewable capacity share</th><th>Fossil-fuel dependency</th><th>Electric vehicles</th></tr></thead>
            <tbody>{r.data.jurisdictions.map((j: any) => j.included
              ? <tr key={j.jurisdiction}><td>{j.name}{j.synthetic ? <> <span className="pill warn">SYNTHETIC</span></> : null}</td><td>{v(j.reGenerationShare)}</td><td>{v(j.reCapacityShare)}</td><td>{v(j.fossilGenerationShare)}</td><td>{v(j.evStock)}</td></tr>
              : <tr key={j.jurisdiction}><td>{j.name}</td><td colSpan={4} className="sub">{j.reason}</td></tr>)}</tbody></table>
        </>
      ) : <p className="sub">{r.error ?? 'Loading…'}</p>}
    </section>
  );
}
