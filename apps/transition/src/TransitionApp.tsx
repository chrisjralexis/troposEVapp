// Tropos Transition — Energy Transition & Climate Intelligence (Phase 6 WS8 MVP).
// Every figure comes from /v1/transition and is computed from PUBLISHED data with its numerator, denominator,
// method and input status. Unavailable values show "—" with the reason. Synthetic data is labelled on every page.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { beginBffSignIn, completeBffSignIn, createBffSessionHolder, createTroposClient, failureText, TroposApiError, type KeyValueStore } from '@tropos/api-client';
import { experienceCentreUrl, technologyLabel } from '@tropos/shared';
import { MixChart, TrendChart } from './charts';
import { AcceptInvitation, Onboarding } from './onboarding';
import { Contributions } from './contributions';
import { fmt, SeriesChart } from './analytics';
import { authUnreachable, COVERAGE_TEXT, createLatest, PERIOD_RE, periodChoices, resolveAuth, type AuthState, type CoverageLevel } from './state';

const API = (import.meta.env.VITE_TROPOS_API_URL as string | undefined) ?? '/api';
const kv: KeyValueStore = {
  get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* ignore */ } },
};
const holder = createBffSessionHolder('');
/** C.7.2: an invitation link (/?invite=<token>) is moved out of the address bar AT ONCE, before anything else loads, so
 *  the token is not kept in history, sent to the identity provider as a referrer, or left on screen. It lives in this
 *  tab's session storage until the invitation is accepted or abandoned. */
const INVITE_KEY = 'tropos.transition.invite';
(() => {
  const t = new URLSearchParams(location.search).get('invite');
  if (t) { kv.set(INVITE_KEY, t); history.replaceState(null, '', '/?invitation=1' + location.hash); }
})();
const store = {
  get: () => { try { return sessionStorage.getItem('tropos.transition.token'); } catch { return null; } },
  set: (v: string | null) => { try { if (v) sessionStorage.setItem('tropos.transition.token', v); else sessionStorage.removeItem('tropos.transition.token'); } catch { /* unavailable */ } },
};

// Synthetic development accounts only (example.invalid); real sign-in is the managed identity provider.
/** Development deep link only (not listed on the sign-in page): the synthetic platform administrator, for onboarding (C.5.2). */
const ADMIN_ACCOUNTS = ['admin@example.invalid'];
export const ACCOUNTS = [
  { email: 'transition.publisher@example.invalid', label: 'Ministry energy director (synthetic)', note: 'Grenada · publisher' },
  { email: 'transition.reviewer@example.invalid', label: 'Regulator analyst (synthetic)', note: 'Grenada · reviewer' },
  { email: 'transition.contributor@example.invalid', label: 'Utility data officer (synthetic)', note: 'Grenada · contributor' },
  { email: 'transition.viewer@example.invalid', label: 'Statistics officer (synthetic)', note: 'Grenada · viewer' },
  { email: 'transition.islanda@example.invalid', label: 'Island A energy officer (fictional)', note: 'Synthetic Island A · all roles' },
  { email: 'transition.regional@example.invalid', label: 'Regional analyst (synthetic)', note: 'CARICOM comparison only' },
];

type Section = 'dashboard' | 'public' | 'analytics' | 'quality' | 'register' | 'ndc' | 'submissions' | 'review' | 'contributions' | 'methodology' | 'reports' | 'regional' | 'onboarding';
const SECTIONS: [Section, string][] = [['dashboard', 'Country dashboard'], ['public', 'Public data'], ['analytics', 'Monthly analytics'], ['quality', 'Data quality'], ['register', 'Project register'], ['ndc', 'NDC tracker'], ['submissions', 'Data submissions'], ['review', 'Review queue'], ['contributions', 'Commercial contributions'],
  ['methodology', 'Methodology'], ['reports', 'Reports'], ['regional', 'Regional comparison'], ['onboarding', 'Onboarding']];
const parse = (): { section: Section; code: string | null } => {
  const m = /^#\/(\w+)(?:\/([A-Z]{2}))?/.exec(location.hash);
  const s = (m?.[1] ?? 'dashboard') as Section;
  return { section: SECTIONS.some(([k]) => k === s) ? s : 'dashboard', code: m?.[2] ?? null };
};
const errText = (e: unknown) => (e instanceof TroposApiError ? `${e.status === 404 ? 'Not found or not shared with your account.' : e.message}${e.correlationId ? ` (ref ${e.correlationId.slice(0, 8)})` : ''}` : 'Tropos Core could not be reached.');
const n = (v: number | null | undefined, unit = '') => (v == null ? '—' : `${v.toLocaleString('en-GB')}${unit ? ` ${unit}` : ''}`);

type Me = { jurisdictions: { code: string; name: string; agency: string; agencyId: string; roles: string[]; regionalOptIn: boolean }[]; regional: boolean; platformAdmin?: boolean; contributionsEnabled?: boolean; methods: any[]; synthetic: boolean; disclaimer: string };

/** Load data for the current selection. When the selection changes, the previous data is cleared at once (never
 *  shown under the new country, period or account), and a late answer for an earlier selection is discarded. */
function useLoad<T>(fn: (() => Promise<T>) | null, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: !!fn });
  const latest = useRef(createLatest());
  const run = useCallback((keep = false) => {
    const ticket = latest.current.next();
    if (!fn) { setState({ loading: false }); return; }
    setState((s) => (keep ? { ...s, loading: true } : { loading: true }));
    fn().then((data) => { if (latest.current.isCurrent(ticket)) setState({ data, loading: false }); })
      .catch((e) => { if (latest.current.isCurrent(ticket)) setState({ loading: false, error: failureText(e) }); });
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { run(); return () => latest.current.cancel(); }, [run]);
  return { ...state, reload: () => run(true) };
}

/** Phase 6.6: one rendering of "loading" and "could not load" for every panel. A failure is an alert with Try again;
 *  it never reads as a loading message, and never as an empty result. */
// C.4 MRV-03: the regional statement mirrors the per-indicator assessment from Core; it never says "comparable" on
// its own authority. "Insufficient information" (too few usable values) is not the same as "incomparable".
const COMPARABILITY_TEXT: Record<string, string> = {
  comparable: 'Comparable: every indicator has at least two countries with usable data on the same basis.',
  comparable_with_caveats: 'Comparable with caveats (listed per indicator):',
  incomparable: 'Not comparable for at least one indicator (reasons per indicator):',
  insufficient_information: 'Insufficient information to compare for at least one indicator:',
};
const ASSESSMENT_LABEL: Record<string, string> = { comparable: 'comparable', comparable_with_caveats: 'comparable with caveats', incomparable: 'not comparable', insufficient_information: 'insufficient information' };
const INDICATOR_LABEL: Record<string, string> = { re_generation_share: 'Renewable generation share', re_supply_share: 'Renewable supply share', re_capacity_share: 'Renewable capacity share', fossil_generation_share: 'Fossil generation share', ev_stock: 'EV stock' };

function Pending({ s, what }: { s: { error?: string; reload?: () => void }; what: string }) {
  return s.error
    ? <p className="banner" role="alert">Could not load {what}. {s.error}{s.reload ? <> <button onClick={s.reload}>Try again</button></> : null}</p>
    : <p className="sub" role="status">Loading {what}…</p>;
}

export function TransitionApp() {
  const [token, setToken] = useState<string | null>(store.get());
  const [auth, setAuth] = useState<AuthState & { checking: boolean }>({ mode: null, oidc: null, error: '', retryable: false, checking: true });
  const [authTry, setAuthTry] = useState(0);
  const [route, setRoute] = useState(parse());
  const [toast, setToast] = useState<{ msg: string; tone: 'ok' | 'warn' } | null>(null);
  const [welcome, setWelcome] = useState<string | null>(null);
  useEffect(() => { const f = () => setRoute(parse()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => {
    (async () => {
      // Fail closed: if the sign-in mode cannot be determined, offer no sign-in at all (never the demo accounts).
      let a: AuthState;
      try { a = resolveAuth(await createTroposClient({ baseUrl: API, timeoutMs: 10_000 }).meta(), location.origin); } catch { a = authUnreachable(); }
      if (a.mode !== 'dev') { store.set(null); setToken(null); } // a stored development token is never used outside development mode
      if (a.mode === 'oidc' && a.oidc) {
        const q = new URLSearchParams(location.search);
        if (q.has('code') || q.has('error')) {
          // C.7.2: the web server (BFF) exchanges the code, accepts a pending invitation and starts the session.
          let ret = '';
          try {
            const r = await completeBffSignIn(location.href, kv);
            ret = r.returnHash;
            holder.adopt(r.accessToken); setToken(r.accessToken);
            if (r.invitation) { kv.set(INVITE_KEY, null); setWelcome(`Invitation accepted: you are now a ${r.invitation.role} for ${r.invitation.jurisdiction}.`); }
          } catch (e) { a = { ...a, error: e instanceof Error ? e.message : 'Sign-in failed' }; }
          history.replaceState(null, '', '/' + (ret || ''));
          if (ret) setRoute(parse());
        } else setToken(await holder.accessToken());
      }
      setAuth({ ...a, checking: false });
    })();
  }, [authTry]);
  const client = useMemo(() => auth.mode === 'oidc'
    ? createTroposClient({ baseUrl: API, getToken: () => holder.accessToken(), onUnauthorized: async () => { const ok = await holder.refresh(); if (!ok) setToken(null); return ok; }, timeoutMs: 20_000 })
    : createTroposClient({ baseUrl: API, getToken: () => token, timeoutMs: 20_000 }), [token, auth.mode]);
  const signIn = async (email: string) => {
    if (auth.mode === 'oidc') { if (auth.oidc) location.assign(await beginBffSignIn(kv, { redirectUri: `${location.origin}/`, returnHash: location.hash })); return; }
    try { const r = await createTroposClient({ baseUrl: API }).devLogin(email); store.set(r.token); setToken(r.token); } catch (e) { setToast({ msg: errText(e), tone: 'warn' }); }
  };
  useEffect(() => { // Experience Centre deep link (development sign-in only): /?as=<synthetic account>
    if (auth.mode !== 'dev') return;
    const as = new URLSearchParams(location.search).get('as');
    // Drop the previous account first: nothing of it may be shown while the new sign-in completes.
    if (as && (ACCOUNTS.some((a) => a.email === as) || ADMIN_ACCOUNTS.includes(as))) { history.replaceState(null, '', '/' + location.hash); store.set(null); setToken(null); void signIn(as); }
  }, [auth.mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const bearer = async () => (auth.mode === 'oidc' ? await holder.accessToken() : token);
  const signOut = async () => { if (auth.mode === 'oidc') await holder.clear(); store.set(null); setToken(null); location.hash = ''; };

  const me = useLoad<Me>(token && auth.mode ? () => client.request('GET', '/v1/transition/me') : null, [token, client, auth.mode]);
  // Called a fixed number of times per render by Onboarding (always the same paths order), so hook order is stable.
  const loadFor = <T,>(path: string) => useLoad<T>(path ? () => client.request<T>('GET', path) : null, [path, client]); // eslint-disable-line react-hooks/rules-of-hooks
  const notify = (msg: string, tone: 'ok' | 'warn' = 'ok') => { setToast({ msg, tone }); setTimeout(() => setToast((t) => (t?.msg === msg ? null : t)), 6000); };

  if (auth.checking) return <main className="tt-main"><p className="sub" role="status">Checking sign-in…</p></main>;
  // C.6.2 / C.7.2: invitation links. Development: accepted directly (the API signs the person in). Identity provider:
  // the person gives their name, signs in (fresh), and the web server accepts the invitation for exactly that identity
  // before starting the session. No account needs to exist beforehand.
  const inviteToken = new URLSearchParams(location.search).has('invitation') ? kv.get(INVITE_KEY) as string | null : null;
  if (inviteToken) return <AcceptInvitation api={API} token={inviteToken} mode={auth.mode === 'oidc' ? 'oidc' : 'dev'}
    onStartSignIn={async (displayName) => {
      if (await holder.accessToken()) await holder.clear(); // never carry another person's session into an acceptance
      location.assign(await beginBffSignIn(kv, { redirectUri: `${location.origin}/`, invitation: { kind: 'transition', token: inviteToken, displayName }, fresh: true }));
    }}
    onCancel={() => { kv.set(INVITE_KEY, null); location.assign('/'); }}
    onSignedIn={(t) => { kv.set(INVITE_KEY, null); if (t && auth.mode === 'dev') { store.set(t); setToken(t); history.replaceState(null, '', '/'); } else location.assign('/'); }} />;
  if (!token || !auth.mode) return <SignIn auth={auth} onSignIn={signIn} onRetry={() => { setAuth((x) => ({ ...x, checking: true })); setAuthTry((n) => n + 1); }} />;
  if (me.error) return <main className="tt-main"><div className="card"><h2>No Tropos Transition access</h2><p className="sub">{me.error}</p><button onClick={signOut}>Sign out</button></div></main>;
  if (!me.data) return <main className="tt-main"><p className="sub" role="status">Loading…</p></main>;
  const js = me.data.jurisdictions;
  const code = route.code && js.some((j) => j.code === route.code) ? route.code : js[0]?.code ?? null;
  const j = js.find((x) => x.code === code) ?? null;
  const roles = new Set(j?.roles ?? []);
  // C.5.2: onboarding only for platform administrators; the regional view for people with Transition access (a
  // platform administrator has none: Core refuses them every data route).
  const visible = SECTIONS.filter(([k]) => (k === 'onboarding' ? !!me.data!.platformAdmin : k === 'regional' ? (me.data!.regional || !!j) : !!j)
    && (k !== 'review' || roles.has('reviewer') || roles.has('publisher')) && (k !== 'submissions' || roles.size > 0)
    // C.6.3: contributions for contributors, reviewers and publishers (never viewers); shown only where the feature is on.
    && (k !== 'contributions' || (!!me.data!.contributionsEnabled && ['contributor', 'reviewer', 'publisher'].some((r) => roles.has(r)))));
  const section = visible.some(([k]) => k === route.section) ? route.section : visible[0]![0];
  const go = (s: Section, c = code) => { location.hash = `#/${s}${c ? `/${c}` : ''}`; };

  return (
    <>
      <header className="tt-bar">
        <div className="tt-brand"><b>Tropos Transition</b><span>Energy Transition &amp; Climate Intelligence{auth.mode === 'dev' ? <> · <a href={experienceCentreUrl(location)}>Back to the Experience Centre</a></> : null}</span></div>
        <div className="row">
          {js.length ? (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>Country
              <select value={code ?? ''} onChange={(e) => go(section, e.target.value)}>{js.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}</select>
            </label>
          ) : null}
          <span className="sub">{j ? `${j.agency} · ${j.roles.join(', ')}` : me.data.regional ? 'Regional analyst' : me.data.platformAdmin ? 'Platform administrator · onboarding only' : ''}</span>
          <button onClick={signOut}>Sign out</button>
        </div>
      </header>
      <nav className="tt-nav" aria-label="Sections">
        {visible.map(([k, label]) => <a key={k} href={`#/${k}${code ? `/${code}` : ''}`} aria-current={k === section ? 'page' : undefined}>{label}</a>)}
      </nav>
      <main className="tt-main">
        {/* Phase 6.7: the Public data section shows real published statistics, so the synthetic warning names what it
            covers (the submitted datasets) instead of contradicting the figures on that page. */}
        {me.data.synthetic ? (section === 'public'
          ? <div className="banner" role="note"><b>Real public statistics on this page.</b> The rest of Tropos Transition uses synthetic demonstration datasets (Grenada submissions invented; Islands A and B fictional). Nothing on this page was submitted through Tropos.</div>
          : <div className="banner" role="note"><b>Synthetic demonstration data.</b> The submitted datasets here were not supplied by a government, utility or regulator. Grenada figures are invented; Islands A and B are fictional. Real published statistics are under Public data.</div>) : null}
        {welcome ? <div role="status" className="banner" style={{ background: 'var(--ok-bg)', color: 'var(--ok-fg)' }}>{welcome} <button type="button" onClick={() => setWelcome(null)}>Dismiss</button></div> : null}
        {toast ? <div role="status" className={`banner`} style={toast.tone === 'ok' ? { background: 'var(--ok-bg)', color: 'var(--ok-fg)' } : undefined}>{toast.msg}</div> : null}
        {section === 'dashboard' && code ? <Dashboard client={client} code={code} /> : null}
        {section === 'public' && code ? <PublicData client={client} code={code} bearer={bearer} /> : null}
        {section === 'analytics' && code ? <Analytics client={client} code={code} /> : null}
        {section === 'quality' && code ? <Quality client={client} code={code} /> : null}
        {section === 'register' && code ? <Register client={client} code={code} /> : null}
        {section === 'ndc' && code ? <Ndc client={client} code={code} /> : null}
        {section === 'submissions' && j ? <Submissions client={client} j={j} canSubmit={roles.has('contributor')} notify={notify} /> : null}
        {section === 'review' && code ? <Review client={client} code={code} roles={roles} notify={notify} /> : null}
        {section === 'contributions' && j ? <Contributions client={client} j={j} notify={notify} /> : null}
        {section === 'methodology' ? <>{code ? <Approvals client={client} code={code} notify={notify} /> : null}{code ? <ReportingPeriods client={client} code={code} notify={notify} canRecord={!!me.data.jurisdictions.find((j) => j.code === code)?.roles.includes('publisher')} /> : null}<Methodology methods={me.data.methods} factors={(me.data as any).factors} /></> : null}
        {section === 'reports' && code ? <Reports client={client} code={code} bearer={bearer} /> : null}
        {section === 'regional' ? <Regional client={client} /> : null}
        {section === 'onboarding' ? <Onboarding client={client} load={loadFor} /> : null}
        <p className="sub" style={{ margin: 0 }}>{me.data.disclaimer}</p>
      </main>
    </>
  );
}

function SignIn({ auth, onSignIn, onRetry }: { auth: AuthState; onSignIn: (email: string) => void; onRetry: () => void }) {
  return (
    <main className="tt-main" style={{ maxWidth: 720 }}>
      <div className="card">
        <div className="tt-brand"><h1 className="tt-brand-title">Tropos Transition</h1><span>Energy Transition &amp; Climate Intelligence</span></div>
        <p className="sub">For governments, utilities, regulators and regional institutions. Data is isolated by country and released only through review and approval.</p>
        {auth.error ? <p className="banner" role="alert">{auth.error}</p> : null}
        {auth.mode === null ? (auth.retryable ? <button onClick={onRetry}>Try again</button> : null)
          : auth.mode === 'oidc' ? <button className="primary" onClick={() => onSignIn('')}>Sign in</button> : (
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
const Coverage = ({ c }: { c?: CoverageLevel }) => (c ? <span className={`pill ${c === 'complete' ? 'ok' : 'warn'}`} title={COVERAGE_TEXT[c]}>{c === 'complete' ? 'COMPLETE' : c === 'partial' ? 'PARTIAL' : 'INCOMPLETE'}</span> : null);
const MethodLink = ({ m }: { m: string }) => <a className="mono" href={`#/methodology?m=${encodeURIComponent(m)}`} title="Open the definition in the methodology register">{m}</a>;
const Basis = ({ b }: { b?: { official: boolean; reasons: string[]; excludedSyntheticDatasets?: number; publication?: { publishedThroughTropos: boolean; approvedByInstitution: string | null; officialStatistics: boolean } } }) => (b ? (
  <div className="sub" role="note">
    {b.publication ? <div><b>Published through Tropos:</b> {b.publication.publishedThroughTropos ? 'yes' : 'no'} · <b>Approved by the institution:</b> {b.publication.approvedByInstitution ?? 'no'} · <b>Official national statistic:</b> {b.publication.officialStatistics ? 'yes' : 'no'}</div> : null}
    {b.official ? 'Official release.' : <>Not an official statistic: {b.reasons.join(' ')}</>}{b.excludedSyntheticDatasets ? ` ${b.excludedSyntheticDatasets} synthetic dataset(s) excluded.` : ''}</div>) : null);

function Dashboard({ client, code }: { client: Client; code: string }) {
  // A link may name a period (#/dashboard/GD?period=2023); otherwise the latest published period.
  const linked = new URLSearchParams(location.hash.split('?')[1] ?? '').get('period');
  const [period, setPeriod] = useState<string>(linked && PERIOD_RE.test(linked) ? linked : '');
  const [choices, setChoices] = useState<{ value: string; label: string }[]>([]);
  const shownCode = useRef(code);
  useEffect(() => { // a period chosen for one country is not carried to another
    if (shownCode.current !== code) { shownCode.current = code; setPeriod(''); setChoices([]); }
  }, [code]);
  const d = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/dashboard${period ? `?period=${period}` : ''}`), [code, period]);
  useEffect(() => { if (d.data?.periods) setChoices(periodChoices(d.data.periods)); }, [d.data]);
  // The selector stays usable while a period loads; figures for the previous selection are never shown meanwhile.
  const selector = (
    <label>Period<select value={period || d.data?.period || ''} onChange={(e) => setPeriod(e.target.value)} disabled={!choices.length}>
      {choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>);
  if (d.error) return <div className="card"><div className="row" style={{ justifyContent: 'flex-end' }}>{selector}</div><Pending s={d} what="the dashboard" /></div>;
  if (!d.data) return <div className="card"><div className="row" style={{ justifyContent: 'space-between' }}><p className="sub" role="status">Loading {code}{period ? ` · ${period}` : ''}…</p>{selector}</div></div>;
  const x = d.data;
  const tile = (k: string, label: string) => {
    const i = x.indicators.find((v: any) => v.indicator === k);
    if (!i) return null;
    return (
      <div key={k} className="card tile">
        <div className="l">{label}</div>
        <div className="v">{i.value == null ? '—' : `${i.status === 'partial' ? '≥ ' : ''}${i.value.toLocaleString('en-GB')}${i.unit === '%' ? ' %' : ` ${i.unit}`}`}{i.secondary?.value != null ? <span className="sub"> / {i.secondary.value} {i.secondary.unit}</span> : null}</div>
        <div className="row" style={{ gap: 6 }}><Status s={i.inputStatus} /><Coverage c={i.coverage?.level} /><MethodLink m={i.method} /></div>
        <div className="sub" style={{ marginTop: 6 }}>{i.reason ? `${i.status === 'partial' ? 'Partial' : 'Unavailable'}: ${i.reason}` : i.denominator != null ? `${n(i.numerator)} of ${n(i.denominator)}` : i.notes[0] ?? ''}</div>
        {i.uncertainty?.quantified ? <div className="sub">Range {i.uncertainty.lower}–{i.uncertainty.upper}{i.unit === '%' ? ' %' : ` ${i.unit}`} (stated uncertainty{i.uncertainty.confidence ? `, ${i.uncertainty.confidence} confidence` : ''})</div>
          : i.value != null ? <div className="sub">Uncertainty not quantified</div> : null}
        {i.approval ? <div className="sub">{i.approval.status === 'approved' ? `Approved here: ${i.approval.institution} (${i.approval.reference})${i.approval.synthetic ? ' — SYNTHETIC' : ''}` : 'Definition not approved in this jurisdiction'}</div> : null}
        {i.factor ? <div className="sub">Factor {i.factor.id} ({i.factor.status})</div> : null}
      </div>
    );
  };
  return (
    <>
      <section className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div><h2>National energy dashboard · {x.period ?? 'no published period'}{x.granularity === 'monthly' ? ' (month)' : ''}</h2><div className="sub">Systems: {x.systems.map((s: any) => s.name).join(', ')}. Published data only.</div></div>
          {selector}
        </div>
        <Basis b={x.dataBasis} />
        {x.periodNotes?.length ? <ul className="sub">{x.periodNotes.map((t: string) => <li key={t}>{t}</li>)}</ul> : null}
        {x.datasetsUsed?.length ? <div className="sub">Datasets used: {x.datasetsUsed.map((u: any) => `${u.kind} ${u.period} v${u.version}`).join(' · ')} · register {x.dataBasis?.methodRegister}</div> : null}
      </section>
      <div className="grid">
        {tile('re_generation_share', 'Renewable generation share')}{tile('re_supply_share', 'Renewable share of supply')}{tile('re_capacity_share', 'Renewable capacity share')}{tile('fossil_generation_share', 'Fossil-fuel share of generation')}
        {tile('electricity_supplied', 'Electricity supplied')}{tile('storage_capacity', 'Battery storage')}{tile('diesel_generation_co2', 'CO₂ from diesel generation (estimate)')}{tile('power_sector_co2', 'Power-sector CO₂ (estimate)')}{tile('ev_stock', 'Electric vehicles')}
      </div>
      {x.period ? <MixChart mix={x.generationMix} period={x.period} /> : null}
      <TrendChart trend={x.trend} />
      <section className="card"><h2>Reporting status</h2>
        <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Dataset</th><th>Latest published period</th><th>Version</th><th>Data</th></tr></thead>
          <tbody>{x.reportingStatus.map((r: any) => <tr key={r.kind}><td>{r.kind}</td><td>{r.latestPublishedPeriod ?? '—'}</td><td>{r.version ?? '—'}</td><td>{r.synthetic == null ? '—' : r.synthetic ? <span className="pill warn">SYNTHETIC</span> : 'submitted'}</td></tr>)}</tbody></table></div>
      </section>
    </>
  );
}

const BASIS: Record<string, string> = { annual_dataset: 'Complete year (annual dataset)', derived_12_months: 'Complete year (twelve monthly datasets)', year_to_date: 'Year to date', annual_other: 'Annual data other than generation (no generation published: not a complete year)', months_incomplete: 'Twelve months published, but incomplete for some systems (not a complete year)', none: 'No data' };
function Analytics({ client, code }: { client: Client; code: string }) {
  const [g, setG] = useState<'monthly' | 'annual'>('monthly');
  const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [sys, setSys] = useState('');
  const qs = new URLSearchParams({ granularity: g, ...(from ? { from } : {}), ...(to ? { to } : {}), ...(sys ? { systems: sys } : {}), bySystem: '1' }).toString();
  const d = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/series?${qs}`), [code, qs]);
  const x = d.data;
  const v = (p: any, k: string) => p.indicators?.[k] ?? null;
  const val = (p: any, k: string, field: 'value' | 'numerator' | 'denominator' = 'value') => { const i = v(p, k); return i && i.status === 'calculated' ? i[field] : null; };
  const why = (p: any, k: string) => (!p.hasData && p.hasData !== undefined ? p.reason : v(p, k)?.reason ?? (v(p, k)?.status === 'partial' ? 'partial coverage' : null));
  const pts = (x?.points ?? []) as any[];
  const label = (p: any) => (p.basis === 'year_to_date' ? `${p.period} (to ${p.through?.slice(5)})` : p.period);
  const months = (x?.availableMonths ?? []) as string[];
  return (
    <>
      <section className="card">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div><h2>Monthly and annual analytics</h2><div className="sub">Published data only. Gaps are months without data or with incomplete coverage — never zero, never interpolated. Capacity and storage are end-of-period levels.</div></div>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <label>View<select value={g} onChange={(e) => { setG(e.target.value as 'monthly' | 'annual'); setFrom(''); setTo(''); }}><option value="monthly">Monthly</option><option value="annual">Annual</option></select></label>
            <label>From<input value={from} onChange={(e) => setFrom(e.target.value)} placeholder={g === 'monthly' ? 'YYYY-MM' : 'YYYY'} size={8} aria-invalid={!!from && !(g === 'monthly' ? /^\d{4}-(0[1-9]|1[0-2])$/ : /^\d{4}$/).test(from)} /></label>
            <label>To<input value={to} onChange={(e) => setTo(e.target.value)} placeholder={g === 'monthly' ? 'YYYY-MM' : 'YYYY'} size={8} aria-invalid={!!to && !(g === 'monthly' ? /^\d{4}-(0[1-9]|1[0-2])$/ : /^\d{4}$/).test(to)} /></label>
            <label>Boundary<select value={sys} onChange={(e) => setSys(e.target.value)}><option value="">National (all systems)</option>{(x?.systems ?? []).map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          </div>
        </div>
        {x ? <div className="sub" style={{ marginTop: 6 }}>{x.granularity === 'monthly' ? `${x.from} to ${x.to}` : `${x.from ?? '—'} to ${x.to ?? '—'}`} · {months.length} published month(s) available · {x.rules.join(' ')}</div> : null}
        {x ? <Basis b={x.dataBasis} /> : null}
      </section>
      {d.error || !x ? <Pending s={d} what="analytics" /> : pts.length === 0 ? <p className="sub">No published data in this range.</p> : (
        <>
          <SeriesChart id="an-share" title="Renewable share of generation" sub="% of net generation (re_generation_share@2.0). Battery discharge and imports excluded." unit="%" dp={1}
            points={pts.map((p) => ({ period: label(p), value: val(p, 're_generation_share'), note: why(p, 're_generation_share') }))} />
          <SeriesChart id="an-mix" title="Generation by source" sub="MWh. Renewable and fossil stacked; technology detail in the table view of the country dashboard." unit="MWh"
            legend={[{ color: 'var(--renewable)', label: 'Renewable' }, { color: 'var(--fossil)', label: 'Fossil fuel' }]}
            points={pts.map((p) => { const re = val(p, 're_generation_share', 'numerator'), all = val(p, 're_generation_share', 'denominator');
              return { period: label(p), value: all, note: why(p, 're_generation_share'), segments: all == null ? undefined : [{ value: re, color: 'var(--renewable)', label: 'Renewable' }, { value: all - re, color: 'var(--fossil)', label: 'Fossil fuel' }] }; })} />
          <SeriesChart id="an-supply" title="Electricity supplied" sub="MWh: generation + imports − exports (electricity_supplied@1.0). Not measured customer demand." unit="MWh"
            points={pts.map((p) => ({ period: label(p), value: val(p, 'electricity_supplied'), note: why(p, 'electricity_supplied') }))} />
          <SeriesChart id="an-cap" title="Installed generating capacity (level at period end)" sub="MW AC, operational. A stock: reported at quarter ends here; months without a reported level are gaps (never carried forward)." unit="MW" dp={1}
            legend={[{ color: 'var(--renewable)', label: 'Renewable' }, { color: 'var(--fossil)', label: 'Fossil fuel' }]}
            points={pts.map((p) => { const re = val(p, 're_capacity_share', 'numerator'), all = val(p, 're_capacity_share', 'denominator');
              return { period: label(p), value: all, note: why(p, 're_capacity_share'), segments: all == null ? undefined : [{ value: re, color: 'var(--renewable)', label: 'Renewable' }, { value: all - re, color: 'var(--fossil)', label: 'Fossil fuel' }] }; })} />
          <SeriesChart id="an-storage" title="Battery storage (level at period end)" sub="MW (energy in MWh in the table note). Not generation capacity." unit="MW" dp={1}
            points={pts.map((p) => { const i = v(p, 'storage_capacity'); return { period: label(p), value: i?.status === 'calculated' ? i.value : null, note: i?.status === 'calculated' ? (i.secondary?.value != null ? `${i.secondary.value} MWh` : null) : why(p, 'storage_capacity') }; })} />
          <SeriesChart id="an-co2" title="CO₂ from diesel generation (estimate)" sub="t CO₂ = litres × diesel_ipcc2006_v1 (factor UNVERIFIED). Diesel generation only — not total power-sector or economy-wide emissions." unit="t CO₂"
            points={pts.map((p) => ({ period: label(p), value: val(p, 'diesel_generation_co2'), note: why(p, 'diesel_generation_co2') }))} />
          {x.granularity === 'monthly' ? (
            <section className="card"><h2>Year-on-year and by electricity system</h2>
              <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Month</th><th className="num">Renewable share</th><th className="num">Same month, previous year</th><th className="num">Change (points)</th>{(x.systems as any[]).map((s) => <th key={s.id} className="num">{s.name}</th>)}</tr></thead>
                <tbody>{pts.map((p) => { const a = val(p, 're_generation_share'), b = p.previousYear?.reGenerationShare ?? null;
                  return <tr key={p.period}><td>{p.period}</td><td className="num">{fmt(a, 1)}</td><td className="num">{fmt(b, 1)}</td><td className="num">{a != null && b != null ? fmt(Math.round((a - b) * 10) / 10, 1) : '—'}</td>
                    {(x.systems as any[]).map((s) => <td key={s.id} className="num">{p.bySystem?.[s.id]?.value == null ? <span title={p.bySystem?.[s.id]?.reason ?? 'no data'}>—</span> : fmt(p.bySystem[s.id].value, 1)}</td>)}</tr>; })}</tbody></table></div>
              <p className="sub">"—" means no data or incomplete coverage for that month (hover for the reason). Changes are shown only when both months are complete.</p>
            </section>
          ) : (
            <section className="card"><h2>Annual and year-to-date</h2>
              <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Year</th><th>Basis</th><th className="num">Renewable share</th><th className="num">Supply share</th><th className="num">Supplied (MWh)</th><th className="num">Capacity share</th><th>Comparable period, previous year</th></tr></thead>
                <tbody>{pts.map((p) => <tr key={p.period}><td>{p.period}</td><td>{BASIS[p.basis] ?? p.basis}{p.basis === 'year_to_date' ? ` (January–${p.through?.slice(5)})` : ''}{p.notes?.[0] && p.basis === 'year_to_date' ? <div className="sub">{p.notes[0]}</div> : null}</td>
                  <td className="num">{fmt(val(p, 're_generation_share'), 1)}</td><td className="num">{fmt(val(p, 're_supply_share'), 1)}</td><td className="num">{fmt(val(p, 'electricity_supplied'))}</td><td className="num">{fmt(val(p, 're_capacity_share'), 1)}</td>
                  <td>{p.ytdComparison ? <>{p.ytdComparison.period}: {fmt(p.ytdComparison.indicators.re_generation_share?.status === 'calculated' ? p.ytdComparison.indicators.re_generation_share.value : null, 1)} %</> : '—'}</td></tr>)}</tbody></table></div>
              <p className="sub">A year-to-date figure is never a full year; it is compared only with the same months of the previous year.</p>
            </section>
          )}
        </>
      )}
    </>
  );
}

// C.9.4.7: the jurisdiction's reporting convention (calendar year by default) and fiscal-year views derived from
// published monthly data. Tropos never chooses a convention: only a publisher records the institution's own decision.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function ReportingPeriods({ client, code, notify, canRecord }: { client: Client; code: string; notify: (m: string, t?: 'ok' | 'warn') => void; canRecord: boolean }) {
  const c = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/reporting-convention`), [code]);
  const fy = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/fiscal-years?metric=generation_mwh`), [code]);
  const [f, setF] = useState({ start: 4, rule: 'span', ref: '', note: '', confirm: false });
  if (!c.data) return <section className="card"><Pending s={c} what="reporting periods" /></section>;
  const cur = c.data.current;
  const record = async () => {
    try {
      const r: any = await client.request('POST', `/v1/transition/jurisdictions/${code}/reporting-convention`, { fiscalYearStartMonth: f.start, labelRule: f.start === 1 ? 'start_year' : f.rule, authorityReference: f.ref, note: f.note || undefined, confirm: true });
      notify(r.unchanged ? 'That is already the convention in force; nothing changed.' : `Recorded as version ${r.version}. Published releases are unchanged.`);
      c.reload(); fy.reload(); setF({ ...f, confirm: false });
    } catch (e) { notify(errText(e), 'warn'); }
  };
  const v = (x: number | null) => (x == null ? '—' : x.toLocaleString('en-GB', { maximumFractionDigits: 1 }));
  return (
    <section className="card" aria-label="Reporting periods"><h2>Reporting periods</h2>
      <p className="sub">{cur.source === 'default_calendar'
        ? 'Calendar years (January to December). This is the default: no fiscal-year convention has been recorded for this jurisdiction.'
        : <>Fiscal year starting in {MONTHS[cur.fiscalYearStartMonth - 1]} (version {cur.version}), recorded under “{cur.authorityReference}”.</>} {c.data.rule}</p>
      {c.data.history.length > 1 ? <p className="sub">Earlier conventions: {c.data.history.filter((h: any) => h.status === 'superseded').map((h: any) => `v${h.version} (${MONTHS[h.fiscalYearStartMonth - 1]} start)`).join(', ')}.</p> : null}
      {fy.data ? (
        <div className="table-scroll" tabIndex={0}><table><caption className="sub">Electricity generation (MWh) by {cur.source === 'default_calendar' ? 'calendar' : 'fiscal'} year, derived from published monthly data</caption>
          <thead><tr><th>Year</th><th>Months</th><th>Technology totals</th><th>Change on previous year</th></tr></thead>
          <tbody>{fy.data.fiscalYears.length ? fy.data.fiscalYears.map((y: any) => (
            <tr key={y.label}><td>{y.label}{y.complete ? null : <> <span className="pill warn">{y.monthsInProgress ? 'IN PROGRESS' : 'PARTIAL'}</span></>}</td>
              <td className="sub">{y.from} to {y.to}{y.partialReason ? <div>{y.partialReason}</div> : null}</td>
              <td><dl className="tech-list">{y.byTechnology.map((t: any) => <div key={t.technology}><dt>{technologyLabel(t.technology)} <span className="mono sub" title="Identifier in data files and exports">{t.technology}</span></dt>
                <dd>{t.value == null ? <span className="sub">— ({t.monthsComplete} of 12 months reported)</span> : <span className="mono">{v(t.value)}</span>}</dd></div>)}</dl></td>
              <td>{y.byTechnology.some((t: any) => t.previous.comparable)
                ? y.byTechnology.map((t: any) => <div key={t.technology}>{technologyLabel(t.technology)}: {t.previous.comparable ? <span className="mono">{`${t.previous.change > 0 ? '+' : ''}${v(t.previous.change)}`} vs {t.previous.label}</span> : <span className="sub">not comparable</span>}</div>)
                : <span className="sub">Not comparable: {y.byTechnology.length ? 'neither year has complete data for any technology' : 'no data'}. Changes are shown only between complete years.</span>}</td></tr>
          )) : <tr><td colSpan={4} className="sub">No published monthly data yet.</td></tr>}</tbody></table></div>
      ) : <Pending s={fy} what="fiscal-year view" />}
      {canRecord ? (
        <details style={{ marginTop: 10 }}><summary>Record this institution's reporting convention</summary>
          <p className="sub">Record only a convention the institution has actually adopted, with its reference. Tropos does not choose one. Each change is kept as a new version; published releases are never edited.</p>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <label>Year starts in<select value={f.start} onChange={(e) => setF({ ...f, start: Number(e.target.value) })}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></label>
            {f.start !== 1 ? <label>Named by<select value={f.rule} onChange={(e) => setF({ ...f, rule: e.target.value })}><option value="span">Both years (FY2026/27)</option><option value="start_year">Starting year (FY2026)</option><option value="end_year">Ending year (FY2027)</option></select></label> : null}
            <label>Authority reference<input value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} placeholder="e.g. decision or circular number" /></label>
            <label>Note<input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
            <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.checked })} /> The institution has adopted this convention</label>
            <button onClick={record} disabled={f.ref.trim().length < 5 || !f.confirm}>Record convention</button>
          </div>
        </details>) : null}
    </section>
  );
}

function Approvals({ client, code, notify }: { client: Client; code: string; notify: (m: string, t?: 'ok' | 'warn') => void }) {
  const d = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/methods`), [code]);
  const [f, setF] = useState({ key: 're_supply_share@1.0', institution: '', reference: '', evidenceRef: '', decidedOn: '', effectiveFrom: '' });
  if (!d.data) return <section className="card"><Pending s={d} what="approvals" /></section>;
  const x = d.data;
  const propose = async () => {
    const sub = x.subjects.find((s: any) => `${s.subject}@${s.version}` === f.key);
    try { const r: any = await client.request('POST', `/v1/transition/jurisdictions/${code}/method-decisions`, { subjectKind: sub.kind, subject: sub.subject, version: sub.version, decision: 'approved',
      institution: f.institution, reference: f.reference, evidenceRef: f.evidenceRef || undefined, decidedOn: f.decidedOn, effectiveFrom: f.effectiveFrom });
      notify(`Recorded as decision ${r.id}; it takes effect only when another publisher confirms it.`); d.reload(); } catch (e) { notify(errText(e), 'warn'); }
  };
  const confirm = async (id: number) => { try { await client.request('POST', `/v1/transition/method-decisions/${id}/confirm`); notify(`Decision ${id} confirmed.`); d.reload(); } catch (e) { notify(errText(e), 'warn'); } };
  return (
    <section className="card"><h2>Approvals in this jurisdiction</h2>
      <p className="sub">{x.note}{x.demonstration ? ' This is a demonstration jurisdiction: every decision here is SYNTHETIC.' : ''}</p>
      <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Definition or factor</th><th>Global status</th><th>Here ({x.period})</th></tr></thead>
        <tbody>{x.subjects.filter((s: any) => s.globalStatus !== 'retired').map((s: any) => <tr key={`${s.subject}@${s.version}`}><td className="mono">{s.subject}@{s.version}</td><td>{s.globalStatus}</td>
          <td>{s.approval.status === 'approved' ? <><span className="pill ok">APPROVED</span> {s.approval.institution} · {s.approval.reference} · {s.approval.decidedOn}{s.approval.synthetic ? <> <span className="pill warn">SYNTHETIC</span></> : null}</> : <span className="pill">{s.approval.status.replace('_', ' ').toUpperCase()}</span>}</td></tr>)}</tbody></table></div>
      <h3 style={{ fontSize: 14 }}>Decision record (append-only)</h3>
      {x.decisions.length === 0 ? <p className="sub">No decisions recorded.</p> : (
        <div className="table-scroll" tabIndex={0}><table><thead><tr><th>#</th><th>Subject</th><th>Decision</th><th>Institution · reference</th><th>Effective</th><th>State</th></tr></thead>
          <tbody>{x.decisions.map((r: any) => <tr key={r.id}><td>{r.id}</td><td className="mono">{r.subject}@{r.version}</td><td>{r.decision}{r.synthetic ? ' (synthetic)' : ''}</td><td>{r.institution} · {r.reference}{r.evidenceRef ? <div className="sub">{r.evidenceRef}</div> : null}</td>
            <td>{r.effectiveFrom}{r.effectiveTo ? ` to ${r.effectiveTo}` : ' onwards'}</td>
            <td>{r.state === 'confirmed' ? 'confirmed' : x.canConfirm && !r.proposedByYou ? <button onClick={() => confirm(r.id)}>Confirm</button> : 'awaiting confirmation by another publisher'}</td></tr>)}</tbody></table></div>
      )}
      {x.canPropose ? (
        <details style={{ marginTop: 10 }}><summary>Record an institution's approval</summary>
          <p className="sub">Record only a decision the institution has actually taken, with its reference. It takes effect when a different publisher confirms it.</p>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <label>Definition<select value={f.key} onChange={(e) => setF({ ...f, key: e.target.value })}>{x.subjects.filter((s: any) => s.globalStatus !== 'retired').map((s: any) => <option key={`${s.subject}@${s.version}`}>{s.subject}@{s.version}</option>)}</select></label>
            <label>Institution<input value={f.institution} onChange={(e) => setF({ ...f, institution: e.target.value })} /></label>
            <label>Reference<input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></label>
            <label>Evidence<input value={f.evidenceRef} onChange={(e) => setF({ ...f, evidenceRef: e.target.value })} /></label>
            <label>Decided on<input type="date" value={f.decidedOn} onChange={(e) => setF({ ...f, decidedOn: e.target.value })} /></label>
            <label>Effective from<input value={f.effectiveFrom} onChange={(e) => setF({ ...f, effectiveFrom: e.target.value })} placeholder="YYYY" size={6} /></label>
            <button onClick={propose} disabled={f.institution.length < 3 || f.reference.length < 2 || !f.decidedOn || !PERIOD_RE.test(f.effectiveFrom)}>Record</button>
          </div>
        </details>) : null}
    </section>
  );
}

function Quality({ client, code }: { client: Client; code: string }) {
  const d = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/quality`), [code]);
  if (!d.data) return <section className="card"><Pending s={d} what="data quality" /></section>;
  const x = d.data, s = x.summary;
  const overdue = x.datasets.filter((r: any) => r.overdue);
  return (
    <>
      <section className="card"><h2>National data quality · as of {x.asOf}</h2><Basis b={x.dataBasis} />
        <div className="grid" style={{ marginTop: 10 }}>
          {[['Overdue datasets', s.overdue], ['Awaiting review', s.awaitingReview], ['Coverage gaps', s.coverageGaps], ['Revisions', s.revisions], ['Definitions approved here', `${s.methodsApproved} of ${s.methodsTotal}`]].map(([l, v]) => (
            <div key={l as string} className="card tile"><div className="l">{l}</div><div className="v">{v}</div></div>))}
        </div>
        <p className="sub">{x.deadlinesNote}</p>
      </section>
      <section className="card"><h2>Expected datasets</h2>
        <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Dataset</th><th>Period</th><th>Due by</th><th>State</th></tr></thead>
          <tbody>{[...overdue, ...x.datasets.filter((r: any) => !r.overdue && r.state !== 'published').slice(0, 10)].map((r: any) => <tr key={`${r.kind}${r.period}`}><td>{r.kind}</td><td>{r.period}</td><td>{r.dueBy}</td><td>{r.overdue ? <span className="pill warn">OVERDUE</span> : null} {r.state}</td></tr>)}</tbody></table></div>
        <p className="sub">{x.datasets.filter((r: any) => r.state === 'published').length} expected dataset(s) are published.</p>
      </section>
      <section className="card"><h2>Coverage gaps and unavailable indicators</h2>
        <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Period</th><th>Indicator</th><th>Coverage</th><th>Why</th></tr></thead>
          <tbody>{x.coverageGaps.map((g: any, i: number) => <tr key={i}><td>{g.period}</td><td className="mono">{g.indicator}</td><td><Coverage c={g.level} /></td><td className="sub">{g.reason}</td></tr>)}</tbody></table></div>
        {x.unavailableIndicators.period ? <p className="sub">Latest complete year {x.unavailableIndicators.period}: {x.unavailableIndicators.indicators.length ? x.unavailableIndicators.indicators.map((i: any) => i.indicator).join(', ') + ' unavailable' : 'every indicator available'}.</p> : null}
      </section>
      <section className="card"><h2>Awaiting review, revisions and stated uncertainty</h2>
        <p className="sub">{x.awaitingReview.length ? `${x.awaitingReview.length} dataset(s) awaiting review: ${x.awaitingReview.map((r: any) => r.title).join('; ')}` : 'Nothing awaiting review that your role can see.'}</p>
        <p className="sub">{x.revisions.length} revision(s): {x.revisions.map((r: any) => `${r.kind} ${r.period} v${r.version} (${r.state})`).join(', ') || 'none'}.</p>
        <p className="sub">Latest month {x.uncertainty.period ?? '—'}: {x.uncertainty.withStatedUncertainty} of {x.uncertainty.values} values have stated uncertainty; {x.uncertainty.withConfidence} state a confidence; {x.uncertainty.verified} are third-party verified.</p>
      </section>
    </>
  );
}

function Register({ client, code }: { client: Client; code: string }) {
  const d = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/register`), [code]);
  if (!d.data) return <Pending s={d} what="this section" />;
  const t = d.data.totals;
  return (
    <section className="card">
      <h2>National renewable energy register</h2><Basis b={d.data.dataBasis} />
      <div className="grid" style={{ margin: '12px 0' }}>
        <div className="card tile"><div className="l">Commissioned (operational)</div><div className="v">{n(t.commissioned.acMw, 'MW AC')}</div><div className="sub">{n(t.commissioned.dcMwp, 'MWp DC')} · storage {n(t.commissioned.storageMw, 'MW')} / {n(t.commissioned.storageMwh, 'MWh')}</div></div>
        <div className="card tile"><div className="l">Pipeline (planned, under construction)</div><div className="v">{n(t.pipeline.acMw, 'MW AC')}</div><div className="sub">{n(t.pipeline.dcMwp, 'MWp DC')} · storage {n(t.pipeline.storageMw, 'MW')} / {n(t.pipeline.storageMwh, 'MWh')}</div></div>
      </div>
      <p className="sub">{t.note}</p>
      <h3 style={{ fontSize: 14 }}>By stage</h3>
      <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Stage</th><th className="num">Projects</th><th className="num">MW AC</th><th className="num">MWp DC</th><th className="num">Storage MW / MWh</th></tr></thead>
        <tbody>{d.data.stages.map((x: any) => <tr key={x.stage}><td>{x.stage.replace(/_/g, ' ')}</td><td className="num">{x.projects}</td><td className="num">{n(x.acMw)}</td><td className="num">{n(x.dcMwp)}</td><td className="num">{x.storageMw == null ? '—' : `${x.storageMw} / ${n(x.storageMwh)}`}</td></tr>)}</tbody></table></div>
      {d.data.pipelineScenario?.baseline ? (
        <div className="card" style={{ margin: '12px 0', borderStyle: 'dashed' }} role="note" aria-label="Pipeline scenario">
          <b>{d.data.pipelineScenario.label}</b>
          <div className="sub">Baseline {d.data.pipelineScenario.baseline.period}: renewable capacity share {d.data.pipelineScenario.baseline.share} % ({n(d.data.pipelineScenario.baseline.reMw)} of {n(d.data.pipelineScenario.baseline.totalMw)} MW AC, operational).{d.data.pipelineScenario.target ? ` Target ${d.data.pipelineScenario.target.code}: ${d.data.pipelineScenario.target.value} ${d.data.pipelineScenario.target.unit} by ${d.data.pipelineScenario.target.year}.` : ''}</div>
          <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Year</th><th className="num">Renewable MW added (cumulative, if built as planned)</th><th className="num">Projected renewable capacity share</th></tr></thead>
            <tbody>{d.data.pipelineScenario.steps.map((x: any) => <tr key={x.year}><td>{x.year}</td><td className="num">{x.addedReMw}</td><td className="num">{x.projectedReCapacityShare} % <span className="pill warn">PROJECTION</span></td></tr>)}</tbody></table></div>
          <ul className="sub">{d.data.pipelineScenario.assumptions.map((a: string) => <li key={a}>{a}</li>)}</ul>
        </div>) : null}
      <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Project</th><th>System</th><th>Technology</th><th>Segment</th><th>Status</th><th className="num">MW AC</th><th className="num">MWp DC</th><th className="num">Storage MW / MWh</th><th>Year</th><th>Data</th></tr></thead>
        <tbody>{d.data.projects.map((p: any, i: number) => <tr key={i}><td>{p.name}</td><td>{p.systemId}</td><td>{p.technology}</td><td>{p.segment.replace(/_/g, ' ')}</td><td>{p.status.replace(/_/g, ' ')}{p.plannedCommissioning ? <div className="sub">planned {p.plannedCommissioning}</div> : null}{p.responsibleOrg ? <div className="sub">{p.responsibleOrg}</div> : null}{p.milestones?.length ? <div className="sub">{p.milestones.map((m: any) => `${m.name} ${m.period} (${m.status})`).join('; ')}</div> : null}</td><td className="num">{n(p.acMw)}</td><td className="num">{n(p.dcMwp)}</td><td className="num">{p.storageMw == null ? '—' : `${p.storageMw} / ${n(p.storageMwh)}`}</td><td>{p.commissionedYear ?? '—'}</td><td><Status s={p.dataStatus} /></td></tr>)}</tbody></table></div>
    </section>
  );
}

function Ndc({ client, code }: { client: Client; code: string }) {
  const d = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/ndc`), [code]);
  if (!d.data) return <Pending s={d} what="this section" />;
  return (
    <section className="card">
      <h2>NDC tracker</h2><Basis b={d.data.dataBasis} />
      <p className="sub">Energy-sector indicators are shown against energy targets only. Economy-wide progress requires the national greenhouse-gas inventory and is never inferred here.</p>
      <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Code</th><th>Target</th><th>Scope</th><th>Baseline → target</th><th>Latest comparable value (calculated)</th><th>Gap · progress</th><th>Implementation (declared by the institution)</th></tr></thead>
        <tbody>{d.data.targets.map((t: any) => (
          <tr key={t.code}><td className="mono">{t.code}</td><td>{t.description}<div className="sub">{t.ndcVersion} · {t.conditionality} · {t.responsibleAgency ?? '—'}{t.evidenceRef ? ` · evidence: ${t.evidenceRef}` : ''}</div></td><td>{t.scope.replace(/_/g, ' ')}</td>
            <td>{t.baselineYear ?? '—'}{t.baselineValue != null ? ` (${t.baselineValue}${t.target?.unit === '%' ? ' %' : ''})` : ''} → {t.targetYear}{t.target ? `: ${t.target.value} ${t.target.unit}` : ''}{t.direction ? <div className="sub">{t.direction}</div> : null}</td>
            <td>{t.progress.assessed ? <><b>{n(t.progress.value)} {t.progress.unit}</b> <span className="sub">({t.progress.period})</span> <Status s={t.progress.inputStatus} /> <Coverage c={t.progress.coverage} /><div><MethodLink m={t.progress.method} /></div>
              {t.progress.laterUnavailable ? <div className="sub">{t.progress.laterUnavailable.period}: unavailable ({t.progress.laterUnavailable.reason})</div> : null}</> : <span className="sub">{t.progress.reason ?? t.progress.note}</span>}</td>
            <td>{t.progress.gap != null ? <>{n(t.progress.gap)} {t.progress.unit} to go{t.progress.progressPct != null ? <div className="sub">{n(t.progress.progressPct)} % of the way from the {t.progress.baseline?.source === "observed" ? "observed" : "declared"} baseline{t.progress.baseline?.note ? ` (${t.progress.baseline.note})` : ""}</div> : null}</> : '—'}</td>
            <td>{t.implementationStatus.replace(/_/g, ' ')}<div className="sub">declared, not calculated</div>
              {t.actions?.length ? <div className="sub">Actions: {t.actions.map((a: any) => `${a.title} (${a.status.replace(/_/g, ' ')}, declared)`).join('; ')}</div> : null}</td></tr>))}</tbody></table></div>
      <h3 style={{ fontSize: 14 }}>Trajectories, interim milestones and projections</h3>
      <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Target</th><th>Observed (complete years)</th><th>Year to date (not comparable)</th><th>Interim milestones (declared)</th><th>Projections (scenarios, not observations)</th><th>Contributions</th></tr></thead>
        <tbody>{d.data.targets.filter((t: any) => t.group === 'energy_and_transport').map((t: any) => { const tr = t.progress?.trajectory ?? [];
          return <tr key={t.code}><td className="mono">{t.code}</td>
            <td>{tr.filter((x: any) => x.kind === 'observed_complete_year').map((x: any) => `${x.period}: ${x.value == null ? '—' : x.value}`).join(' · ') || '—'}</td>
            <td>{tr.filter((x: any) => x.kind === 'observed_year_to_date').map((x: any) => `${x.period}: ${x.value == null ? '—' : x.value}`).join(' · ') || '—'}</td>
            <td>{(t.milestones ?? []).map((m: any) => `${m.period}: ${m.value} ${m.unit}`).join(' · ') || '—'}</td>
            <td>{(t.projections ?? []).map((m: any) => `${m.period}: ${m.value} ${m.unit} (${m.scenario})`).join(' · ') || '—'}</td>
            <td>{(t.contributions ?? []).map((m: any) => `${m.title}: ${m.value ?? '—'} ${m.unit ?? ''} (${m.status})`).join(' · ') || '—'}</td></tr>; })}</tbody></table></div>
      <p className="sub">Economy-wide and other-sector commitments are listed above but tracked separately: they need the national greenhouse-gas inventory.</p>
      {d.data.policy ? (<>
        <h3 style={{ fontSize: 14 }}>Policies, deadlines and actions {d.data.policy.dataset.synthetic ? <span className="pill warn">SYNTHETIC</span> : null}</h3>
        <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Type</th><th>Title</th><th>Version or date</th><th>Status (declared)</th><th>Responsible</th></tr></thead>
          <tbody>{[...d.data.policy.policies, ...d.data.policy.deadlines, ...d.data.policy.actions].map((x: any) => <tr key={`${x.type}${x.ref}`}><td>{x.type}</td><td>{x.title}</td><td>{x.policyVersion ? `v${x.policyVersion}` : ''} {x.date ?? ''}</td>
            <td>{x.status.replace(/_/g, ' ')}{x.overdue ? <> <span className="pill warn">OVERDUE</span></> : null}</td><td>{x.responsible ?? '—'}</td></tr>)}</tbody></table></div>
        <p className="sub">{d.data.policy.distinctions.observations}; projections are {d.data.policy.distinctions.projections}; {d.data.policy.distinctions.declaredStatus}.</p>
      </>) : null}
    </section>
  );
}


const SCOPES: [string, string, string][] = [['generation', 'generation', 'Generation by technology + diesel fuel'], ['imports_exports', 'generation', 'Imports and exports (generation dataset)'],
  ['capacity', 'capacity', 'Installed capacity and storage'], ['ev', 'ev', 'Electric vehicle registrations'], ['projects', 'projects', 'Renewable project register'], ['ndc', 'ndc', 'NDC targets'],
  ['policy', 'policy', 'Policy workspace: milestones, actions, deadlines, policies, projections']];

/** Guided submission (Phase 6.2 §8): choose → template → file → check (nothing stored) → submit. */
function Submissions({ client, j, canSubmit, notify }: { client: Client; j: { code: string; agencyId: string; agency: string }; canSubmit: boolean; notify: (m: string, t?: 'ok' | 'warn') => void }) {
  const list = useLoad<any>(() => client.request('GET', `/v1/transition/submissions?jurisdiction=${j.code}`), [j.code]);
  const [scope, setScope] = useState('generation');
  const kind = SCOPES.find((x) => x[0] === scope)![1];
  const [f, setF] = useState({ period: String(new Date().getUTCFullYear() - 1), title: '', sourceStatement: '', csv: '', synthetic: true });
  const [issues, setIssues] = useState<{ line: number; message: string; guidance?: string | null }[] | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const change = (patch: Partial<typeof f>) => { setF({ ...f, ...patch }); setPreview(null); setIssues(null); };
  const template = async () => {
    try {
      const text: any = await client.request('GET', `/v1/transition/jurisdictions/${j.code}/templates/${scope}?period=${f.period}`);
      const url = URL.createObjectURL(new Blob([String(text)], { type: 'text/csv' })); const a = document.createElement('a'); a.href = url; a.download = `tropos-${j.code}-${scope}-${f.period}-template.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
      if (!f.csv) change({ csv: String(text) });
    } catch (e) { notify(errText(e), 'warn'); }
  };
  const upload = async (file: File | undefined) => { if (file) change({ csv: await file.text() }); };
  const check = async () => {
    setBusy(true);
    try { const r: any = await client.request('POST', '/v1/transition/submissions/preview', { jurisdiction: j.code, kind, period: f.period, csv: f.csv, synthetic: f.synthetic }); setPreview(r); setIssues(r.issues.length ? r.issues : null); }
    catch (e) { notify(errText(e), 'warn'); } finally { setBusy(false); }
  };
  const submit = async () => {
    setBusy(true); setIssues(null);
    try { const r: any = await client.request('POST', '/v1/transition/submissions', { ...f, kind, jurisdiction: j.code, agencyId: j.agencyId }); notify(`Submitted and validated (version ${r.version}, ${r.rows} rows). It now waits for review.`); setPreview(null); list.reload(); }
    catch (e) { if (e instanceof TroposApiError && (e.details as any)?.issues) setIssues((e.details as any).issues); else notify(errText(e), 'warn'); }
    finally { setBusy(false); }
  };
  const step = (n: number, t: string) => <h3 style={{ fontSize: 14, margin: '14px 0 6px' }}><span className="pill">{n}</span> {t}</h3>;
  return (
    <>
      {canSubmit ? (
        <section className="card" aria-labelledby="sub-h">
          <h2 id="sub-h">New submission · {j.agency}</h2>
          <p className="sub">Nothing is stored until step 5. Declare every row: a value, <span className="mono">0</span> for a confirmed zero, <span className="mono">unavailable</span> (with a reason if you can), or coverage <span className="mono">not_applicable</span> where the technology does not exist in that system. Missing data is never zero, and nothing is marked not applicable for you.</p>
          {step(1, 'Choose the dataset and period')}
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <label>Dataset<select value={scope} onChange={(e) => { setScope(e.target.value); change({ csv: '' }); }}>{SCOPES.map(([k, , l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label>Period (YYYY or YYYY-MM)<input value={f.period} onChange={(e) => change({ period: e.target.value })} size={8} aria-invalid={!PERIOD_RE.test(f.period)} /></label>
          </div>
          {step(2, 'Get the template for this country\'s electricity systems')}
          <button onClick={template} disabled={!PERIOD_RE.test(f.period)}>Download template</button> <span className="sub">Lists every system and technology; values and statuses are blank for you to complete.</span>
          {step(3, 'Fill it in and paste or upload it')}
          <label>Upload a file<input type="file" accept=".csv,text/csv" onChange={(e) => upload(e.target.files?.[0])} /></label>
          <label style={{ marginTop: 8 }}>CSV<textarea className="mono" rows={8} value={f.csv} onChange={(e) => change({ csv: e.target.value })} /></label>
          {step(4, 'Check the file (nothing is stored)')}
          <button onClick={check} disabled={busy || f.csv.length < 10 || !PERIOD_RE.test(f.period)}>Check file</button>
          {preview ? (
            <div role="status" style={{ marginTop: 8 }}>
              <b>{preview.ok ? 'Ready to submit.' : `Not ready: ${preview.issues.length} issue(s)${preview.provenance ? '; ' + preview.provenance : ''}.`}</b>
              <div className="sub">This would be version {preview.wouldCreate.version}{preview.wouldCreate.supersedesOnPublication ? `, superseding published version ${preview.wouldCreate.supersedesOnPublication.version} only if it is approved and published` : ''}. {preview.note}</div>
              {preview.indicatorPreview.length ? <ul className="sub">{preview.indicatorPreview.map((i: any) => <li key={i.indicator}><span className="mono">{i.indicator}</span>: {i.status === 'calculated' ? 'would be calculated' : `${i.status} — ${i.reason}`}</li>)}</ul> : null}
            </div>) : null}
          {issues ? <div role="alert" style={{ marginTop: 10 }}><b>Not stored: {issues.length} issue(s)</b>
            <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Line</th><th>Problem</th><th>How to fix it</th></tr></thead><tbody>{issues.slice(0, 50).map((i, k) => <tr key={k}><td>{i.line}</td><td>{i.message}</td><td className="sub">{i.guidance ?? ''}</td></tr>)}</tbody></table></div></div> : null}
          {step(5, 'Describe and submit')}
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <label style={{ flex: 1, minWidth: 220 }}>Title<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
          </div>
          <label style={{ marginTop: 10 }}>Source of the data (who produced it, how)<input value={f.sourceStatement} onChange={(e) => setF({ ...f, sourceStatement: e.target.value })} /></label>
          <label style={{ marginTop: 10, display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={f.synthetic} onChange={(e) => change({ synthetic: e.target.checked })} /> This is synthetic test data</label>
          <div className="row" style={{ marginTop: 10 }}><button className="primary" disabled={busy || f.title.length < 5 || f.sourceStatement.length < 10 || !PERIOD_RE.test(f.period) || f.csv.length < 10} onClick={submit}>{busy ? 'Validating…' : 'Validate and submit'}</button></div>
        </section>
      ) : null}
      <DatasetTable client={client} rows={list.data?.data ?? []} title="Datasets" loading={list.loading} error={list.error} />
    </>
  );
}

function DatasetTable({ client, rows, title, actions, loading, error }: { client: Client; rows: any[]; title: string; actions?: (d: any) => React.ReactNode; loading?: boolean; error?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const detail = useLoad<any>(open ? () => client.request('GET', `/v1/transition/submissions/${open}`) : null, [open]);
  return (
    <section className="card"><h2>{title}</h2>
      {error || (loading && rows.length === 0) ? <Pending s={{ error }} what={title.toLowerCase()} /> : rows.length === 0 ? <p className="sub">Nothing here.</p> : (
        <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Dataset</th><th>Kind</th><th>Year</th><th>Version</th><th>State</th><th>Data</th><th /></tr></thead>
          <tbody>{rows.map((d) => (
            <tr key={d.id}><td>{d.title}<div className="sub">{d.source}</div></td><td>{d.kind}</td><td>{d.period}</td><td>{d.version}</td><td><span className={`pill ${d.state === 'published' ? 'ok' : ''}`}>{d.state}</span></td>
              <td>{d.synthetic ? <span className="pill warn">SYNTHETIC</span> : 'submitted'}</td>
              <td className="row" style={{ border: 0 }}><button onClick={() => setOpen(open === d.id ? null : d.id)} aria-expanded={open === d.id}>{open === d.id ? 'Hide' : 'History'}</button>{actions?.(d)}</td></tr>))}</tbody></table></div>
      )}
      {open && !detail.data ? <Pending s={detail} what="the history" /> : null}
      {open && detail.data ? (
        <div style={{ marginTop: 12 }}><b>Decision history</b>
          <ol className="sub">{detail.data.history.map((h: any, i: number) => <li key={i}>{h.to} · {h.role}{h.actorIsYou ? ' (you)' : ''} · {new Date(h.at).toLocaleString('en-GB')}{h.note ? ` — ${h.note}` : ''}</li>)}</ol>
          <div className="sub">{detail.data.rows.length} row(s) · version {detail.data.version} · methodology register {detail.data.methodologyVersion}{detail.data.supersedesId ? ` · supersedes ${detail.data.supersedesId}` : ''}</div>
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
    try {
      const r: any = await client.request('POST', `/v1/transition/submissions/${d.id}/decision`, { action, note });
      notify(`${d.title}: ${action === 'publish' ? `published (state ${r.state}); release manifest ${String(r.manifestSha256 ?? '').slice(0, 12)}… recorded` : `${action} recorded (state ${r.state})`}.`);
    } catch (e) { notify(errText(e), 'warn'); }
    list.reload(); // refresh either way: another officer may have acted first
  };
  return (
    <>
      <p className="sub" style={{ margin: 0 }}>Separation of duties: you cannot decide on a dataset you submitted, and the reviewer of a dataset cannot also approve it. Reviewers review or return; publishers approve, publish or return. Publishing writes an immutable release manifest.</p>
      <DatasetTable client={client} rows={queue} title="Review queue" loading={list.loading} error={list.error} actions={(d) => (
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

function Methodology({ methods, factors }: { methods: any[]; factors?: any[] }) {
  const focus = new URLSearchParams(location.hash.split('?')[1] ?? '').get('m');
  useEffect(() => { if (focus) document.getElementById(`m-${focus}`)?.scrollIntoView({ block: 'center' }); }, [focus]);
  return (
    <section className="card"><h2>Indicator and methodology register</h2>
      <p className="sub">Every figure cites one of these definitions and its version. No definition is approved by a national authority: "draft" means proposed by Tropos; "retired" versions stay listed so that releases issued with them remain reproducible.</p>
      <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Indicator</th><th>Numerator</th><th>Denominator</th><th>Boundary, coverage and exclusions</th><th>Status</th></tr></thead>
        <tbody>{methods.map((m) => { const id = `${m.indicator}@${m.version}`; return (
          <tr key={id} id={`m-${id}`} aria-current={focus === id ? 'true' : undefined} style={focus === id ? { outline: '2px solid var(--accent, #00b894)' } : undefined}>
            <td><b>{m.name}</b><div className="mono">{id} · {m.unit}{m.quantity ? ` · ${m.quantity.replace(/_/g, ' ')}` : ''}</div>{m.supersededBy ? <div className="sub">Replaced by {m.supersededBy}</div> : null}</td>
            <td>{m.numerator}</td><td>{m.denominator ?? '—'}</td>
            <td>{m.boundary}{m.coverage ? <div className="sub"><b>Coverage:</b> {m.coverage}</div> : null}<ul className="sub">{m.exclusions.map((x: string) => <li key={x}>{x}</li>)}</ul>{m.factor ? <div className="sub">Factor: {m.factor}</div> : null}</td>
            <td><span className="pill warn">{m.status}</span></td></tr>); })}</tbody></table></div>
      {factors?.length ? (<>
        <h3 style={{ fontSize: 14 }}>Emission factors</h3>
        <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Factor</th><th className="num">Value</th><th>Source and applicability</th><th>Status</th></tr></thead>
          <tbody>{factors.map((f) => <tr key={f.id}><td className="mono">{f.id}</td><td className="num">{f.value} {f.unit}</td><td>{f.source}<div className="sub">{f.applicability}</div></td><td><span className="pill warn">{f.status}</span></td></tr>)}</tbody></table></div>
      </>) : null}
    </section>
  );
}

function Reports({ client, code, bearer }: { client: Client; code: string; bearer: () => Promise<string | null> }) {
  const [period, setPeriod] = useState('2025');
  const [msg, setMsg] = useState<string | null>(null);
  const valid = PERIOD_RE.test(period);
  const r = useLoad<any>(valid ? () => client.request('GET', `/v1/transition/jurisdictions/${code}/report?period=${period}`) : null, [code, period]);
  const hist = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/releases`), [code]);
  const save = async (path: string, name: string) => {
    setMsg(null);
    const res = await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${(await bearer()) ?? ''}` } });
    if (!res.ok) { setMsg(`Download failed (${res.status}).`); return; }
    const url = URL.createObjectURL(await res.blob()); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const base = `/v1/transition/jurisdictions/${code}`;
  const year = period.slice(0, 4);
  return (<>
    <section className="card report-print"><h2>Energy report card</h2>
      <div className="row no-print" style={{ alignItems: 'flex-end' }}><label>Period (YYYY or YYYY-MM)<input value={period} onChange={(e) => setPeriod(e.target.value)} size={8} aria-invalid={!valid} /></label>
        <button onClick={() => save(`${base}/report?period=${period}&format=csv`, `tropos-transition-${code}-${period}.csv`)} disabled={!valid}>Download CSV</button>
        <button onClick={() => window.print()} disabled={!valid || !r.data}>Print</button></div>
      <p className="print-only sub">Tropos Transition · {code} · {period} · printed {new Date().toISOString().slice(0, 10)}. Not official statistics.</p>
      {!valid ? <p className="sub" role="alert">Enter a year (2025) or a month (2025-06).</p> : r.data ? (
        <>
          <Basis b={r.data.dataBasis} />
          {r.data.periodNotes?.length ? <ul className="sub">{r.data.periodNotes.map((t: string) => <li key={t}>{t}</li>)}</ul> : null}
          <div className="table-scroll" tabIndex={0}><table style={{ marginTop: 10 }}><thead><tr><th>Indicator</th><th className="num">Value</th><th>Input</th><th>Coverage</th><th>Method</th></tr></thead>
            <tbody>{r.data.indicators.map((i: any) => <tr key={i.indicator}><td>{i.name}{i.reason ? <div className="sub">{i.status === 'partial' ? 'Partial' : 'Unavailable'}: {i.reason}</div> : null}</td><td className="num">{i.value == null ? '—' : `${i.value.toLocaleString('en-GB')} ${i.unit}`}</td><td><Status s={i.inputStatus} /></td><td><Coverage c={i.coverage?.level} /></td><td><MethodLink m={i.method} /></td></tr>)}</tbody></table></div>
          <h3 style={{ fontSize: 14 }}>Datasets and approvals (evidence package)</h3>
          <ul className="sub">{r.data.datasets.map((d: any) => <li key={d.id}>{d.title} · v{d.version} · {d.source} · {d.approvals.map((a: any) => `${a.step} by ${a.role}`).join(', ')}{d.release?.manifestSha256 ? <> · release manifest <span className="mono">{d.release.manifestSha256.slice(0, 12)}…</span></> : ' · no release manifest (published before manifests were recorded)'}</li>)}</ul>
          <p className="sub print-only">{r.data.disclaimer}</p>
        </>
      ) : <Pending s={r} what="this report" />}
    </section>
    <section className="card no-print" aria-label="Report downloads"><h2>Reports and exports</h2>
      <p className="sub">Each download is limited to this jurisdiction, is recorded in the audit log and ends with its data basis and disclaimer. Unknown values are left empty, never 0.</p>
      <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Report</th><th>Contents</th><th></th></tr></thead><tbody>
        <tr><td>Monthly national report</td><td className="sub">Every month of {year}: indicators with coverage, method and source datasets; missing months are marked as gaps.</td><td><button onClick={() => save(`${base}/series?granularity=monthly&from=${year}-01&to=${year}-12&format=csv`, `tropos-transition-${code}-${year}-monthly.csv`)}>Monthly CSV</button></td></tr>
        <tr><td>Annual series</td><td className="sub">Each year with its basis (annual dataset, twelve months, or year to date).</td><td><button onClick={() => save(`${base}/series?granularity=annual&format=csv`, `tropos-transition-${code}-annual.csv`)}>Annual CSV</button></td></tr>
        <tr><td>Data-quality report</td><td className="sub">Expected datasets and illustrative deadlines, coverage gaps, method approvals, revisions, unavailable indicators.</td><td><button onClick={() => save(`${base}/quality?format=csv`, `tropos-transition-${code}-data-quality.csv`)}>Quality CSV</button></td></tr>
        <tr><td>Project pipeline report</td><td className="sub">Projects by stage; installed and pipeline listed separately; the scenario is labelled as such.</td><td><button onClick={() => save(`${base}/register?format=csv`, `tropos-transition-${code}-pipeline.csv`)}>Pipeline CSV</button></td></tr>
        <tr><td>Methodology and evidence package</td><td className="sub">The {period} report with the method register, factors, recorded approvals and the full release manifests.</td><td><button disabled={!valid} onClick={() => save(`${base}/report?period=${period}&format=evidence`, `tropos-transition-${code}-${period}-evidence.json`)}>Evidence JSON</button></td></tr>
      </tbody></table></div>
      {msg ? <p className="sub" role="alert">{msg}</p> : null}
    </section>
    <section className="card no-print" aria-label="Release history"><h2>Release history</h2>
      <p className="sub">{hist.data?.note ?? ''}</p>
      {hist.data ? <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Period</th><th>Dataset</th><th>Version</th><th>State</th><th>Manifest</th><th></th></tr></thead>
        <tbody>{hist.data.releases.map((x: any) => <tr key={x.datasetId}><td>{x.period}</td><td>{x.title}{x.synthetic ? <> <span className="pill warn">SYNTHETIC</span></> : null}</td><td>v{x.version}</td><td>{x.state}</td>
          <td>{x.legacy ? <span className="sub">Legacy: no manifest</span> : <><span className="mono">{x.manifestSha256.slice(0, 12)}…</span> {x.verified ? <span className="pill ok">verified</span> : <span className="pill warn">hash mismatch</span>}</>}</td>
          <td>{x.legacy ? null : <button onClick={() => save(`/v1/transition/releases/${x.datasetId}`, `tropos-release-${x.datasetId}.json`)}>Manifest</button>}</td></tr>)}</tbody></table></div> : <Pending s={hist} what="the release history" />}
    </section>
    <section className="card no-print" aria-label="Public release page"><h2>Public release page <span className="pill">disabled</span></h2>
      <p className="sub">Design only. A public page would show the published indicators, their data basis, method versions and release hashes, with no row-level data and no names. It stays disabled until the jurisdiction's institutions decide to publish, agree what appears and where it is hosted (docs/72-transition-reporting.md).</p>
      <button disabled title="Disabled until an institution decides to publish">Publish public page</button>
    </section>
  </>);
}

function Regional({ client }: { client: Client }) {
  const [period, setPeriod] = useState('2025');
  const valid = PERIOD_RE.test(period);
  const r = useLoad<any>(valid ? () => client.request('GET', `/v1/transition/regional?period=${period}`) : null, [period]);
  const v = (x: any) => (x.value == null ? <span className="sub">— {x.reason ?? ''}</span> : <>{x.value.toLocaleString('en-GB')} {x.unit} <Status s={x.inputStatus} /> <Coverage c={x.coverage} /></>);
  return (
    <section className="card"><h2>CARICOM regional comparison</h2>
      <div className="row" style={{ alignItems: 'flex-end' }}><label>Period (YYYY or YYYY-MM)<input value={period} onChange={(e) => setPeriod(e.target.value)} size={8} aria-invalid={!valid} /></label></div>
      {!valid ? <p className="sub" role="alert">Enter a year (2025) or a month (2025-06).</p> : r.data ? (
        <>
          <p className="sub">{r.data.note}</p><Basis b={r.data.dataBasis} />
          {!r.data.harmonised ? <p className="sub" role="note">Not harmonised: datasets were submitted under different methodology registers ({r.data.methodologyVersions.join(', ')}).</p> : null}
          {r.data.compatibility ? <div role="note" aria-label="Comparability" className="sub" style={{ marginTop: 8 }}><strong>{COMPARABILITY_TEXT[r.data.compatibility.assessment as string] ?? (r.data.compatibility.comparable ? 'Comparable.' : 'Compare with care:')}</strong>
            {r.data.compatibility.indicators ? <ul>{Object.entries(r.data.compatibility.indicators as Record<string, any>).map(([k, a]) => (
              <li key={k}>{INDICATOR_LABEL[k] ?? k}: {ASSESSMENT_LABEL[a.assessment as string] ?? a.assessment} ({a.usable} countr{a.usable === 1 ? 'y' : 'ies'} with usable data){[...a.reasons, ...a.caveats].length ? ` — ${[...a.reasons, ...a.caveats].join(' ')}` : ''}</li>))}</ul>
              : r.data.compatibility.issues.length ? <ul>{r.data.compatibility.issues.map((t: string) => <li key={t}>{t}</li>)}</ul> : null} {r.data.compatibility.boundaryNote}</div> : null}
          <div className="table-scroll" tabIndex={0}><table style={{ marginTop: 10 }}><thead><tr><th>Jurisdiction</th><th>Renewable generation share</th><th>Renewable capacity share</th><th>Fossil-fuel share of generation</th><th>Electric vehicles</th><th>Boundary and period</th></tr></thead>
            <tbody>{r.data.jurisdictions.map((j: any) => j.included
              ? <tr key={j.jurisdiction}><td>{j.name}{j.synthetic ? <> <span className="pill warn">SYNTHETIC</span></> : null}</td><td>{v(j.reGenerationShare)}</td><td>{v(j.reCapacityShare)}</td><td>{v(j.fossilGenerationShare)}</td><td>{v(j.evStock)}</td><td className="sub">{j.compatibility ? <>{j.compatibility.boundary.join(', ')} · {j.compatibility.periodBasis} · generation share v{j.compatibility.methods.re_generation_share ?? '—'}</> : '—'}</td></tr>
              : <tr key={j.jurisdiction}><td>{j.name}</td><td colSpan={5} className="sub">{j.reason}</td></tr>)}</tbody></table></div>
        </>
      ) : <Pending s={r} what="this report" />}
    </section>
  );
}

// ── Public data (Phase 6.7) ─────────────────────────────────────────────────────────────────────────────────────
// National reference statistics from licensed public sources (World Bank WDI first). Kept visually and in the data
// apart from the datasets submitted through Tropos: these are the publisher's figures, not Tropos measurements, not
// verified by Tropos, and never government-approved Tropos data. Shown only when the indicator's licence allows
// display (enforced in Core); exports and rankings only where the licence allows them (uses.export / uses.derive).
type PublicObs = { period: string; value: number | null; provenance: string; datasetVersion: string; retrievedAt: string; originalRef: string; superseded: boolean };
type Uses = { display: boolean; api: boolean; export: boolean; derive: boolean };
type PublicInd = { source: string; code: string; name: string; unit: string; decimals: number | null; definition: string | null; limitations: string | null; provider: string | null; originalUrl: string | null; metadataRef: string | null; licence: { status: string; name: string | null; url: string | null; evidence: string | null }; uses: Uses; attribution: string; exportable: boolean; observations: PublicObs[] };
type PublicMembership = { organisation: string; classification: string; effectiveDate: string | null; evidence: string; sourceUrl: string; verifiedOn: string | null };
type PublicTerr = { iso2: string; name: string; politicalStatus: string; administeringState: string | null; wbCode: string | null; caricom: string | null; oecs: string | null; unfcccParty: boolean; climateReporting: string; membershipSource: string; memberships: PublicMembership[] };
type MembershipCounts = { reported: { caricomFull: number; caricomAssociate: number; oecsProtocol: number; oecsAssociate: number; reportedOn: string }; registry: { caricomFull: number; caricomAssociate: number; oecsProtocol: number; oecsAssociate: number } };
type PublicRestricted = { code: string; name: string; provider: string | null; publisher: string; dataset: string; originalUrl: string | null; reason: string };
type PublicSrc = { id: string; publisher: string; datasetName: string; originalUrl: string; licence: { status: string; name: string | null }; verification: string; lastIngestedAt: string | null; qualityLimitations: string | null; integration: string };
type PublicDoc = { id: string; territory: string; kind: string; title: string; publisher: string; documentDate: string | null; registeredOn: string | null; version: string | null; url: string; extraction: string; verified: boolean; note: string };
type SourcesRes = { data: PublicSrc[]; territories: PublicTerr[]; membershipVerified: boolean; membershipCounts?: MembershipCounts; knownGaps?: string[]; documents: PublicDoc[] };

const fmtPub = (v: number | null | undefined, i: { unit: string; decimals: number | null }) => {
  if (v == null) return '—';
  if (i.unit === 'USD' && Math.abs(v) >= 1e6) return `US$${(v / 1e9).toLocaleString('en-GB', { maximumFractionDigits: 2 })} bn`;
  // Small percentages keep two decimals (1.97 %, not "2 %"): rounding would hide real differences between islands.
  const dp = i.unit === '%' && Math.abs(v) < 10 ? 2 : i.decimals ?? 1;
  return `${v.toLocaleString('en-GB', { maximumFractionDigits: dp })}${i.unit === '%' ? ' %' : ''}`;
};
const unitLabel = (u: string) => (u === 'USD' ? 'US$' : u);
const latestOf = (o: PublicObs[]) => [...o].reverse().find((x) => !x.superseded && x.value != null) ?? null;
const PUB_VIEWS = [['profile', 'Country profile'], ['compare', 'Compare countries'], ['quality', 'Data quality'], ['sources', 'Sources and documents']] as const;

function PublicData({ client, code, bearer }: { client: Client; code: string; bearer: () => Promise<string | null> }) {
  const [view, setView] = useState<(typeof PUB_VIEWS)[number][0]>('profile');
  const src = useLoad(() => client.request<SourcesRes>('GET', '/v1/public-data/sources'), [client]);
  return (
    <>
      <div className="card" role="note" aria-label="About public data">
        <b>Public reference statistics.</b> <span className="sub">Figures published by the source named on each item. They describe the country, not Tropos-connected assets or datasets submitted through Tropos; they are not verified by Tropos and are not government-approved Tropos data. Each figure shows its own year: a historical value is not a current one. A year without a published value shows "—", never zero.</span>
      </div>
      <div className="row" role="group" aria-label="Public data views">{PUB_VIEWS.map(([k, l]) => <button key={k} aria-pressed={view === k} className={view === k ? 'primary' : ''} onClick={() => setView(k)}>{l}</button>)}</div>
      {view === 'profile' ? <PublicProfile client={client} code={code} bearer={bearer} terr={src.data?.territories.find((t) => t.iso2 === code)} /> : null}
      {view === 'compare' ? <PublicCompare client={client} code={code} sources={src} /> : null}
      {view === 'quality' ? <PublicQuality client={client} /> : null}
      {view === 'sources' ? <PublicSources s={src} /> : null}
    </>
  );
}

/** Indicators held for internal licence review: named and linked, never shown with values (Phase 6.7.3). */
function PublicReferenceOnly({ items }: { items: PublicRestricted[] }) {
  if (!items.length) return null;
  return (
    <section className="card" aria-labelledby="pub-ref-h">
      <h2 id="pub-ref-h">Reference only: values not shown</h2>
      <p className="sub">Tropos holds these indicators for internal licence review. Commercial display has not been confirmed by the data owner, so their values are not shown, served or exported. Follow the link to read them at the source.</p>
      <ul>{items.map((i) => <li key={i.code}><b>{i.name}</b> <span className="mono sub">{i.code}</span> · {i.publisher}, {i.dataset}{i.provider ? <> · original data: {i.provider.split(';')[0]!.replace(/,\s*uri:.*$/, '')}</> : null}{i.originalUrl ? <> · <a href={i.originalUrl} target="_blank" rel="noopener noreferrer">Original source</a></> : null}</li>)}</ul>
    </section>
  );
}

function PublicProfile({ client, code, bearer, terr }: { client: Client; code: string; bearer: () => Promise<string | null>; terr?: PublicTerr }) {
  const d = useLoad(() => client.request<{ territory: string; note: string; indicators: PublicInd[]; restricted?: PublicRestricted[] }>('GET', `/v1/public-data/profile?territory=${encodeURIComponent(code)}`), [client, code]);
  const years = useMemo(() => [...new Set((d.data?.indicators ?? []).flatMap((i) => i.observations.map((o) => o.period)))].sort(), [d.data]);
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const f = from || years[Math.max(0, years.length - 15)] || ''; const t = to || years[years.length - 1] || '';
  const download = async () => {
    const tok = await bearer();
    const r = await fetch(`${API}/v1/public-data/observations.csv?territory=${encodeURIComponent(code)}`, { headers: tok ? { authorization: `Bearer ${tok}` } : {} });
    if (!r.ok) return;
    const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = `tropos-public-${code}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  if (d.error || !d.data) return <section className="card"><h2>Public reference data · {code}</h2><Pending s={d} what="public data" /></section>;
  const inds = d.data.indicators;
  const restricted = d.data.restricted ?? [];
  if (!inds.length) return <><section className="card" aria-labelledby="pub-h"><h2 id="pub-h">Public reference data · {code}</h2><p className="sub">No public indicator is cleared for display for {code} yet. Sources stay hidden until their licence allows it (see Sources and documents).</p></section><PublicReferenceOnly items={restricted} /></>;
  const by = (c: string) => inds.find((i) => i.code === c);
  const TILES = ['SP.POP.TOTL', 'NY.GDP.MKTP.CD', 'EG.ELC.ACCS.ZS', 'EG.ELC.RNEW.ZS', 'EG.FEC.RNEW.ZS', 'EG.USE.ELEC.KH.PC'];
  const gaps = inds.filter((i) => !latestOf(i.observations));
  // "Historical, not current": more than two years older than the newest year with a value anywhere in this profile
  // (no wall-clock dependence). Grenada: the 2021 renewable share and 2022 final-energy share are historical.
  const newest = Math.max(...inds.map((i) => Number(latestOf(i.observations)?.period ?? 0)));
  return (
    <>
      <section className="card" aria-labelledby="pub-h">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div><h2 id="pub-h">Public reference data · {terr?.name ?? code}</h2>
            <p className="sub">{terr ? `${terr.caricom ? `CARICOM ${terr.caricom === 'full' ? 'Member State' : 'associate member'}` : 'Not a CARICOM member'}${terr.oecs ? ` · OECS ${terr.oecs === 'full' ? 'Protocol Member' : 'associate member'}` : ''}${terr.unfcccParty ? ' · UNFCCC Party (own NDC)' : ' · climate reporting via administering state'}${terr.memberships?.some((m) => !m.verifiedOn) ? ' · membership not yet verified' : ''}` : ''}</p></div>
          {inds.some((i) => i.uses.export) ? <button onClick={download}>Download CSV (exportable indicators, with attribution)</button> : null}
        </div>
        <div className="grid">{TILES.map((c) => {
          const i = by(c); if (!i) return null;
          const l = latestOf(i.observations);
          return (
            <div key={c} className="card" style={{ padding: 12 }}>
              <div className="sub">{i.name}</div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{l ? fmtPub(l.value, i) : '—'}</div>
              <div className="sub">{l ? `${l.period} · publicly reported · ${newest - Number(l.period) > 2 ? 'historical, not current' : 'latest published'}` : 'Not published by the source for this country'}</div>
              {!i.uses.api ? <div className="sub" style={{ marginTop: 4 }}><span className="pill warn">DISPLAY ONLY</span> underlying data from the IEA; not exported</div> : null}
            </div>
          );
        })}</div>
      </section>
      <section className="card" aria-labelledby="pub-range-h">
        <h2 id="pub-range-h">Historical trends</h2>
        <div className="row">
          <label>From<select value={f} onChange={(e) => setFrom(e.target.value)}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
          <label>To<select value={t} onChange={(e) => setTo(e.target.value)}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
          <span className="sub">Comparison period {f}–{t}. Hatched markers are years without a published value (not zero).</span>
        </div>
      </section>
      {inds.map((i) => (
        <SeriesChart key={i.code} id={`pub-${i.code}`} title={i.name} sub={`${i.attribution}`} unit={i.unit === 'USD' ? 'US$ million' : unitLabel(i.unit)} dp={i.unit === 'USD' ? 0 : i.unit === '%' ? 2 : i.decimals ?? 1}
          points={i.observations.filter((o) => !o.superseded && o.period >= f && o.period <= t).map((o) => ({ period: o.period, value: i.unit === 'USD' && o.value != null ? Math.round(o.value / 1e6) : o.value, note: o.value == null ? 'not published by the source' : null }))} />
      ))}
      <section className="card" aria-labelledby="pub-gaps-h">
        <h2 id="pub-gaps-h">Data gaps and limitations</h2>
        {gaps.length ? <p>{gaps.map((i) => i.name).join('; ')}: <b>no value published</b> for {terr?.name ?? code} in this dataset. Shown as "—", never zero.</p> : <p className="sub">Every displayed indicator has at least one published value.</p>}
        <p className="sub">Renewable electricity figures are shares of electricity <i>generated</i> in the year shown; they are not current renewable penetration, not capacity, and not progress against an economy-wide emissions target. GDP is in current US dollars (millions in the chart).</p>
        {inds.map((i) => (
          <details key={i.code}><summary>{i.name}</summary>
            <p className="sub">{i.definition ?? 'No definition in the source metadata.'}</p>
            {i.limitations ? <p className="sub">Limitations (from the source): {i.limitations}</p> : null}
            <p className="sub">{i.attribution} Licence evidence: {i.licence.evidence ?? '—'}. Permitted uses: display{i.uses.api ? ', API' : ''}{i.uses.export ? ', export' : ''}{i.uses.derive ? ', derived figures' : ''}.{i.originalUrl ? <> <a href={i.originalUrl} target="_blank" rel="noopener noreferrer">Original source</a></> : null}</p>
          </details>
        ))}
      </section>
      <PublicReferenceOnly items={restricted} />
    </>
  );
}

type CompareRow = { territory: string; name: string; wbCovered: boolean; status: 'value' | 'unavailable' | 'no_series'; value: number | null; latest: { period: string; value: number } | null; stale: boolean };
type CompareRes = { indicator: PublicInd; year: string | null; rows: CompareRow[]; coverage: { selected: number; withValue: number; noSeries: number }; rankable: boolean; note: string; series?: Record<string, { period: string; value: number | null }[]> };

function PublicCompare({ client, code, sources }: { client: Client; code: string; sources: { data?: SourcesRes } }) {
  const terrs = sources.data?.territories ?? [];
  const inds = (sources.data?.data.find((x) => x.id === 'worldbank.wdi') as unknown as { indicators?: { code: string; name: string; customerVisible: boolean }[] } | undefined)?.indicators?.filter((i) => i.customerVisible) ?? [];
  const [indicator, setIndicator] = useState('EG.ELC.ACCS.ZS');
  const [sel, setSel] = useState<string[]>(() => [code, 'BB', 'LC', 'VC', 'DM', 'AG', 'KN', 'MS'].filter((x, i, a) => a.indexOf(x) === i));
  const [year, setYear] = useState('');
  const [mode, setMode] = useState<'year' | 'trend'>('year');
  const d = useLoad(() => (sel.length ? client.request<CompareRes>('GET', `/v1/public-data/compare?indicator=${encodeURIComponent(indicator)}&territories=${sel.join(',')}${year ? `&year=${year}` : ''}&series=1`) : Promise.resolve(null)), [client, indicator, sel.join(','), year]);
  const r = d.data;
  const years = useMemo(() => [...new Set(Object.values(r?.series ?? {}).flat().map((p) => p.period))].sort(), [r]);
  const rows = r ? (r.rankable && mode === 'year' ? [...r.rows].sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity)) : r.rows) : [];
  const max = Math.max(1e-9, ...rows.map((x) => x.value ?? 0));
  const exportCsv = () => {
    if (!r || !r.indicator.uses.export) return;
    const lines = [`# ${r.indicator.attribution}`, '# Same indicator and observation year for every territory. Empty value = not published (not zero). No regional average.',
      ['territory', 'name', 'indicator', 'year', 'value', 'status'].join(','), ...r.rows.map((x) => [x.territory, `"${x.name}"`, r.indicator.code, r.year ?? '', x.value ?? '', x.status].join(','))];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/csv' })); a.download = `tropos-compare-${r.indicator.code}-${r.year}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  const toggle = (t: string) => setSel((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]));
  return (
    <section className="card" aria-labelledby="cmp-h">
      <h2 id="cmp-h">Compare countries (public data)</h2>
      <p className="sub">One indicator, the same observation year, for each selected territory. No regional average is calculated: national percentages cannot be averaged without weights and full coverage.</p>
      <div className="row">
        <label>Indicator<select value={indicator} onChange={(e) => setIndicator(e.target.value)}>{inds.map((i) => <option key={i.code} value={i.code}>{i.name}</option>)}</select></label>
        <label>Year<select value={year} onChange={(e) => setYear(e.target.value)}><option value="">Latest year with a value</option>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
        <div role="group" aria-label="View" className="row"><button aria-pressed={mode === 'year'} onClick={() => setMode('year')}>One year</button><button aria-pressed={mode === 'trend'} onClick={() => setMode('trend')}>Historical trend</button></div>
        {r?.indicator.uses.export ? <button onClick={exportCsv}>Export comparison (CSV)</button> : null}
      </div>
      <fieldset style={{ border: '1px solid var(--line)', borderRadius: 10, marginTop: 10 }}>
        <legend className="sub">Territories ({sel.length} selected)</legend>
        <div className="row" style={{ gap: 4 }}>{terrs.map((t) => (
          <label key={t.iso2} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 13, marginRight: 8 }}>
            <input type="checkbox" checked={sel.includes(t.iso2)} onChange={() => toggle(t.iso2)} />{t.name}{!t.wbCode ? <span className="sub"> (no World Bank series)</span> : null}
          </label>))}</div>
      </fieldset>
      {d.error ? <Pending s={d} what="the comparison" /> : !r ? <p className="sub">{sel.length ? 'Loading the comparison…' : 'Select at least one territory.'}</p> : (
        <>
          <p className="sub" role="status">{r.indicator.name}, {mode === 'year' ? `year ${r.year ?? '—'}` : 'all published years'}: {r.coverage.withValue} of {r.coverage.selected} selected territories have a value{mode === 'year' ? ` for ${r.year}` : ''}; {r.coverage.noSeries} {r.coverage.noSeries === 1 ? 'has' : 'have'} no series in this dataset. This is not complete CARICOM coverage. {r.rankable ? (mode === 'year' ? 'Sorted by value.' : '') : 'Not ranked: derived figures from this indicator are not cleared by its licence.'}</p>
          {mode === 'year' ? (
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Comparison table"><table>
              <thead><tr><th scope="col">Territory</th><th scope="col">Value ({r.year})</th><th scope="col" style={{ width: '35%' }}><span className="sr-only">Bar</span></th><th scope="col">Latest published</th></tr></thead>
              <tbody>{rows.map((x) => (
                <tr key={x.territory}><td>{x.name}</td>
                  <td>{x.status === 'value' ? fmtPub(x.value, r.indicator) : x.status === 'no_series' ? <span className="sub">no series</span> : <span className="sub">— not published</span>}</td>
                  <td aria-hidden="true">{x.value != null ? <div style={{ height: 10, width: `${Math.max(2, (x.value / max) * 100)}%`, background: 'var(--accent)', borderRadius: 4 }} /> : <div className="gap-mark" style={{ height: 10, width: 24 }} />}</td>
                  <td className="sub">{x.latest ? `${fmtPub(x.latest.value, r.indicator)} (${x.latest.period})` : '—'}{x.stale ? <> <span className="pill warn">STALE</span></> : null}</td></tr>))}</tbody>
            </table></div>
          ) : (
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Historical trend table"><table>
              <thead><tr><th scope="col">Year</th>{r.rows.map((x) => <th key={x.territory} scope="col">{x.name}</th>)}</tr></thead>
              <tbody>{years.map((y) => <tr key={y}><td>{y}</td>{r.rows.map((x) => { const p = r.series?.[x.territory]?.find((s) => s.period === y); return <td key={x.territory} className="num">{p ? fmtPub(p.value, r.indicator) : '—'}</td>; })}</tr>)}</tbody>
            </table></div>
          )}
          <p className="sub">{r.indicator.attribution} STALE: the territory's latest value is more than 3 years older than the newest value in the selection. {r.indicator.originalUrl ? <a href={r.indicator.originalUrl} target="_blank" rel="noopener noreferrer">Original source</a> : null}</p>
        </>
      )}
    </section>
  );
}

type QualityRes = { sources: number; indicators: { code: string; name: string; licenceStatus: string; uses: Uses; provider: string | null }[]; cleared: number; uncleared: number; records: number; withValue: number; missing: number; territories: string[]; latestYear: string | null;
  admin: null | { revisions: number; latestRun: { finishedAt: string; status: string; seen: number } | null; runs: { id: number; source: string; mode: string; status: string; startedAt: string; finishedAt: string | null; seen: number; inserted: number; unchanged: number; revised: number; rejected: number; sha256: string | null; errors: string[] }[] } };

function PublicQuality({ client }: { client: Client }) {
  const d = useLoad(() => client.request<QualityRes>('GET', '/v1/public-data/quality'), [client]);
  if (d.error || !d.data) return <section className="card"><h2>Public data quality</h2><Pending s={d} what="data quality" /></section>;
  const q = d.data;
  const tile = (label: string, v: string | number) => <div className="card" style={{ padding: 12 }}><div className="sub">{label}</div><div style={{ fontSize: 20, fontWeight: 700 }}>{v}</div></div>;
  return (
    <section className="card" aria-labelledby="pq-h">
      <h2 id="pq-h">Public data quality</h2>
      <div className="grid">{tile('Registered sources', q.sources)}{tile('Indicators cleared for display', `${q.cleared} of ${q.cleared + q.uncleared}`)}{tile('Records (current)', q.records.toLocaleString('en-GB'))}{tile('With a value', q.withValue.toLocaleString('en-GB'))}{tile('Not published (missing)', q.missing.toLocaleString('en-GB'))}{tile('Territories with data', q.territories.length)}{tile('Latest observation year', q.latestYear ?? '—')}</div>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Indicator permissions"><table style={{ marginTop: 10 }}>
        <thead><tr><th scope="col">Indicator</th><th scope="col">Licence</th><th scope="col">Display</th><th scope="col">API</th><th scope="col">Export</th><th scope="col">Derived</th></tr></thead>
        <tbody>{q.indicators.map((i) => <tr key={i.code}><td>{i.name}<br /><span className="mono sub">{i.code}</span></td><td><span className={`pill ${i.licenceStatus === 'green' ? 'ok' : 'warn'}`}>{i.licenceStatus.toUpperCase()}</span></td>
          {(['display', 'api', 'export', 'derive'] as const).map((u) => <td key={u}>{i.uses[u] ? 'Yes' : 'No'}</td>)}</tr>)}</tbody>
      </table></div>
      {q.admin ? (
        <>
          <h3>Ingestion runs (platform administrators)</h3>
          <p className="sub">Latest successful import: {q.admin.latestRun ? `${q.admin.latestRun.finishedAt.slice(0, 16).replace('T', ' ')} (${q.admin.latestRun.seen} records)` : 'none'} · revised records: {q.admin.revisions}</p>
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Ingestion runs"><table>
            <thead><tr><th scope="col">Run</th><th scope="col">Status</th><th scope="col">Finished</th><th scope="col">Seen / new / unchanged / revised / rejected</th><th scope="col">Bundle SHA-256</th><th scope="col">Errors</th></tr></thead>
            <tbody>{q.admin.runs.map((x) => <tr key={x.id}><td>{x.id} · {x.mode}</td><td>{x.status}</td><td>{x.finishedAt ? x.finishedAt.slice(0, 16).replace('T', ' ') : '—'}</td><td className="mono">{x.seen} / {x.inserted} / {x.unchanged} / {x.revised} / {x.rejected}</td><td className="mono">{x.sha256 ? `${x.sha256.slice(0, 12)}…` : '—'}</td><td className="sub">{x.errors.length ? x.errors.slice(0, 3).join('; ') : 'none'}</td></tr>)}</tbody>
          </table></div>
        </>
      ) : <p className="sub">Ingestion run details are visible to platform administrators.</p>}
    </section>
  );
}

function PublicSources({ s }: { s: { data?: SourcesRes; error?: string; reload?: () => void } }) {
  if (s.error || !s.data) return <section className="card"><h2>Sources and documents</h2><Pending s={s} what="the source register" /></section>;
  const src = s.data;
  return (
    <>
      <section className="card" aria-labelledby="pubsrc-h">
        <h2 id="pubsrc-h">Source register</h2>
        <p className="sub">Every public source Tropos knows about, with its licence status. GREEN: use verified as permitted, with conditions. AMBER: under review, not shown or redistributed. RED: restricted. Publicly accessible does not mean openly licensed.</p>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Public data sources"><table>
          <thead><tr><th scope="col">Source</th><th scope="col">Licence</th><th scope="col">Status</th><th scope="col">Last ingested</th></tr></thead>
          <tbody>{src.data.map((x) => (
            <tr key={x.id}><td><a href={x.originalUrl} target="_blank" rel="noopener noreferrer">{x.publisher}</a><br /><span className="sub">{x.datasetName}</span></td>
              <td className="sub">{x.licence.name ?? 'Unknown (treated as AMBER)'}</td>
              <td><span className={`pill ${x.licence.status === 'green' ? 'ok' : 'warn'}`}>{x.licence.status.toUpperCase()}</span></td>
              <td className="sub">{x.lastIngestedAt ? x.lastIngestedAt.slice(0, 10) : 'never'}</td></tr>))}</tbody>
        </table></div>
      </section>
      <section className="card" aria-labelledby="pubdoc-h">
        <h2 id="pubdoc-h">NDC and policy documents (references only)</h2>
        <p className="sub">Titles, dates and links only. No text, figure or target is extracted into Tropos data until reuse is cleared. These references are separate from the submission and review workflow and are not government-approved Tropos data.</p>
        <ul>{src.documents.map((x) => <li key={x.id}><a href={x.url} target="_blank" rel="noopener noreferrer">{x.title}</a> · {x.publisher} · document {x.documentDate ?? '—'}{x.registeredOn ? `, registered ${x.registeredOn}` : ''} · {x.version ?? ''} · <span className="pill warn">{x.extraction === 'cleared' ? 'CLEARED' : 'EXTRACTION PENDING CLEARANCE'}</span>{x.verified ? null : <span className="sub"> (details not yet checked against the live page)</span>}</li>)}</ul>
      </section>
      <section className="card" aria-labelledby="pubterr-h">
        <h2 id="pubterr-h">Territories and regional membership</h2>
        <p className="sub">Membership is political status; it says nothing about whether a dataset covers the place ("World Bank series"). Only sovereign UNFCCC Parties submit their own NDC; territories are covered by their administering state's reporting.</p>
        <p className="sub" role="status">{src.membershipVerified ? 'Every membership verified against its official page.' : 'Not yet verified: caricom.org and oecs.int could not be reached from the development environment. Each row shows its evidence and its official page to check.'}
          {src.membershipCounts ? ` Reported by the owner on ${src.membershipCounts.reported.reportedOn}: CARICOM ${src.membershipCounts.reported.caricomFull} full and ${src.membershipCounts.reported.caricomAssociate} associate members; OECS ${src.membershipCounts.reported.oecsProtocol} Protocol and ${src.membershipCounts.reported.oecsAssociate} associate members. This registry lists ${src.membershipCounts.registry.caricomFull} + ${src.membershipCounts.registry.caricomAssociate} and ${src.membershipCounts.registry.oecsProtocol} + ${src.membershipCounts.registry.oecsAssociate}.` : ''}</p>
        {src.knownGaps?.length ? <ul className="sub">{src.knownGaps.map((g) => <li key={g}>{g}</li>)}</ul> : null}
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Territories"><table>
          <thead><tr><th scope="col">Territory</th><th scope="col">Status</th><th scope="col">CARICOM</th><th scope="col">OECS</th><th scope="col">World Bank series</th><th scope="col">Climate reporting</th></tr></thead>
          <tbody>{src.territories.map((t) => {
            const m = (org: string) => t.memberships?.find((x) => x.organisation === org);
            const cell = (org: string, label: string | null) => { const x = m(org); return x ? <>{label}{x.effectiveDate ? <span className="sub"> from {x.effectiveDate}</span> : null}<br /><a className="sub" href={x.sourceUrl} target="_blank" rel="noopener noreferrer">{x.verifiedOn ? `verified ${x.verifiedOn}` : x.evidence === 'owner-reported' ? 'owner-reported, to verify' : 'to verify'}</a></> : '—'; };
            return <tr key={t.iso2}><td>{t.name} <span className="mono sub">{t.iso2}</span></td>
              <td className="sub">{({ sovereign: 'Sovereign state', uk_overseas_territory: 'UK overseas territory', french_overseas_region: 'French overseas region', french_overseas_collectivity: 'French overseas collectivity' } as Record<string, string>)[t.politicalStatus] ?? '—'}</td>
              <td>{cell('CARICOM', t.caricom === 'full' ? 'Member State' : t.caricom === 'associate' ? 'Associate' : null)}</td>
              <td>{cell('OECS', t.oecs === 'full' ? 'Protocol Member' : t.oecs === 'associate' ? 'Associate' : null)}</td>
              <td>{t.wbCode ? 'Yes' : 'No series'}</td>
              <td className="sub">{t.climateReporting === 'own_ndc' ? 'Own NDC (UNFCCC Party)' : `Via administering state${t.administeringState ? ` (${t.administeringState})` : ''}`}</td></tr>;
          })}</tbody>
        </table></div>
      </section>
    </>
  );
}
