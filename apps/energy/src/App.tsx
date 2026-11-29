import { useCallback, useEffect, useState } from 'react';
import { createTroposClient, TroposApiError, type EnergySiteDetail, type Recommendations } from '@tropos/api-client';
import type { EnergySiteSummaryDto, Money } from '@tropos/shared';
import { EnergyChart, Source, Tile } from './components';
import { fixed, formatMoney, kwh, pct, tonnes } from './format';

const API = (import.meta.env.VITE_TROPOS_API_URL as string | undefined) ?? '/api';
const store = {
  get: () => { try { return sessionStorage.getItem('tropos.energy.token'); } catch { return null; } },
  set: (v: string | null) => { try { v ? sessionStorage.setItem('tropos.energy.token', v) : sessionStorage.removeItem('tropos.energy.token'); } catch { /* storage unavailable */ } },
};

// Synthetic development accounts only (example.invalid). Real sign-in uses the managed identity provider.
const DEMO_ACCOUNTS = [
  { email: 'energy.manager@example.invalid', label: 'REAP asset manager', note: 'All REAP-managed client portfolios' },
  { email: 'host@example.invalid', label: 'Coral Cove Resort (fictional)', note: 'Solar + battery + EV charging host' },
  { email: 'facilities@example.invalid', label: 'Harbour Foods facilities (fictional)', note: 'Single C&I site' },
  { email: 'technician@example.invalid', label: 'REAP O&M technician', note: 'Granted one site only' },
];

type Route = { name: 'portfolio' } | { name: 'site'; id: string };
const parseRoute = (): Route => { const m = location.hash.match(/^#\/site\/([a-z0-9_]+)$/); return m ? { name: 'site', id: m[1]! } : { name: 'portfolio' }; };

export function App() {
  const [token, setToken] = useState<string | null>(store.get());
  const [me, setMe] = useState<{ name: string; roles: string } | null>(null);
  const [route, setRoute] = useState<Route>(parseRoute());
  const [error, setError] = useState<string | null>(null);
  const client = createTroposClient({ baseUrl: API, getToken: () => token });

  useEffect(() => { const f = () => setRoute(parseRoute()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => {
    if (!token) { setMe(null); return; }
    client.me().then((m) => setMe({ name: m.user.displayName, roles: [...new Set(m.memberships.map((x) => x.role))].join(', ') }))
      .catch(() => { store.set(null); setToken(null); });
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  const login = async (email: string) => {
    setError(null);
    try { const r = await client.devLogin(email); store.set(r.token); setToken(r.token); }
    catch (e) { setError(e instanceof TroposApiError ? `${e.message}${e.correlationId ? ` (ref ${e.correlationId.slice(0, 8)})` : ''}` : 'Sign-in failed'); }
  };
  const logout = () => { store.set(null); setToken(null); location.hash = ''; };

  return (
    <>
      <header className="top">
        <div className="bar">
          <div className="brand"><span className="dot" aria-hidden /> TROPOS ENERGY</div>
          {me && <div className="who">{me.name} · {me.roles}<button onClick={logout}>Sign out</button></div>}
          <span className="sim" title="All readings are synthetic. No inverter, battery or meter is connected.">SYNTHETIC DATA · MONITOR ONLY</span>
        </div>
      </header>
      <main className="shell">
        {error && <p className="err" role="alert">{error}</p>}
        {!token ? <Login onPick={login} /> : route.name === 'site' ? <SiteView id={route.id} client={client} /> : <Portfolio client={client} />}
      </main>
    </>
  );
}

function Login({ onPick }: { onPick: (email: string) => void }) {
  return (
    <section className="login card" aria-labelledby="login-h">
      <h1 id="login-h" style={{ marginTop: 0 }}>Sign in</h1>
      <p className="sub">Development sandbox. Choose a synthetic account to see how access differs by role.</p>
      <ul>{DEMO_ACCOUNTS.map((a) => <li key={a.email}><button onClick={() => onPick(a.email)}><strong>{a.label}</strong><br /><span className="muted">{a.note}</span></button></li>)}</ul>
    </section>
  );
}

type Client = ReturnType<typeof createTroposClient>;

function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  const run = useCallback(() => {
    setState({ loading: true });
    fn().then((data) => setState({ data, loading: false })).catch((e) => setState({ loading: false, error: e instanceof TroposApiError ? (e.status === 404 ? 'Not found or not shared with your account.' : e.message) : 'Could not load data' }));
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(run, [run]);
  return { ...state, retry: run };
}

function Status({ loading, error, retry }: { loading: boolean; error?: string; retry: () => void }) {
  if (loading) return <p className="muted" role="status">Loading…</p>;
  if (error) return <div className="err" role="alert">{error} <button onClick={retry}>Retry</button></div>;
  return null;
}

function Portfolio({ client }: { client: Client }) {
  const r = useLoad(() => client.energySites(), []);
  if (!r.data) return <><h1>Portfolio</h1><Status {...r} /></>;
  const { data, portfolio } = r.data;
  return (
    <>
      <h1>Portfolio</h1>
      <p className="sub">Last 30 days · {portfolio.sites} site{portfolio.sites === 1 ? '' : 's'} · {fixed(portfolio.dcKwp, 1)} kWp DC</p>
      <div className="grid tiles">
        <Tile label="Generation" value={kwh(portfolio.generationKwh)} source="measured" note="Synthetic meter data" />
        <Tile label="Avoided CO₂" value={tonnes(portfolio.avoidedKgCo2)} source="estimated" note="Grid factor 0.634 kg/kWh — to verify" />
        <Tile label="Est. savings" value={formatMoney(portfolio.estimatedSavings as Money)} source="estimated" note="Placeholder tariffs" />
        <Tile label="Open alarms" value={portfolio.openAlarms} source="reported" />
      </div>
      <h2 style={{ marginTop: 24 }}>Sites</h2>
      {data.length === 0 ? <div className="card muted">No sites are shared with this account.</div> : (
        <div className="card scroll">
          <table>
            <thead><tr><th>Site</th><th>Segment</th><th className="num">kWp</th><th className="num">Generation</th><th className="num">Specific yield</th><th className="num">PR</th><th className="num">Self-suff.</th><th className="num">Data</th><th>Status</th></tr></thead>
            <tbody>{data.map((s) => <SiteRow key={s.id} s={s} />)}</tbody>
          </table>
        </div>
      )}
      <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>PR (performance ratio) is shown only where plane-of-array irradiance is measured; otherwise “—”. Underperformance then falls back to an expected-yield model (estimated).</p>
    </>
  );
}

function perfBadge(s: EnergySiteSummaryDto) {
  const u = s.underperformance;
  if (!u) return <Source s="unavailable" label="NO DATA" />;
  const label = u.severity === 'none' ? 'ON TRACK' : u.severity === 'watch' ? 'WATCH' : 'INVESTIGATE';
  return <Source s={u.severity === 'none' ? 'measured' : 'estimated'} label={`${label} · ${pct(u.ratio)}`} />;
}

function SiteRow({ s }: { s: EnergySiteSummaryDto }) {
  const go = () => { location.hash = `#/site/${s.id}`; };
  return (
    <tr className="link" onClick={go}>
      <td><a href={`#/site/${s.id}`} onClick={(e) => e.stopPropagation()}>{s.name}</a><div className="muted" style={{ fontSize: 12 }}>{s.portfolio}{s.chargingSiteId ? ' · EV charging on site' : ''}</div></td>
      <td>{s.segment}</td><td className="num">{fixed(s.dcKwp, 1)}</td><td className="num">{kwh(s.generationKwh)}</td>
      <td className="num">{fixed(s.specificYield, 1)}</td><td className="num">{pct(s.performanceRatio)}</td><td className="num">{pct(s.selfSufficiency)}</td>
      <td className="num">{pct(s.dataCompleteness)}</td><td>{perfBadge(s)}{s.openAlarms > 0 && <span className="badge" style={{ background: '#FDF1EF', color: '#8E2B20', marginLeft: 6 }}>{s.openAlarms} alarm</span>}</td>
    </tr>
  );
}

function SiteView({ id, client }: { id: string; client: Client }) {
  const r = useLoad(() => client.energySite(id), [id]);
  const rec = useLoad<Recommendations | null>(() => client.recommendations(id).catch(() => null), [id]);
  const s: EnergySiteDetail | undefined = r.data;
  return (
    <>
      <button className="back" onClick={() => { location.hash = ''; }}>← Portfolio</button>
      {!s ? <Status {...r} /> : (
        <>
          <h1>{s.name}</h1>
          <p className="sub">{s.portfolio} · {s.segment} · {s.parish} · {fixed(s.dcKwp, 1)} kWp · times in {s.timezone}</p>
          <div className="grid tiles">
            <Tile label="Generation (30 d)" value={kwh(s.generationKwh)} source="measured" note={`Expected ${kwh(s.expectedKwh)} (estimated)`} />
            <Tile label="Performance ratio" value={pct(s.performanceRatio)} source={s.performanceRatio == null ? 'unavailable' : 'calculated'} note={s.performanceRatio == null ? 'No irradiance sensor on site' : 'IEC 61724-1 simplified'} />
            <Tile label="Self-consumption" value={pct(s.selfConsumption)} source="calculated" />
            <Tile label="Self-sufficiency" value={pct(s.selfSufficiency)} source="calculated" />
            <Tile label="Grid import / export" value={<span style={{ fontSize: 18 }}>{kwh(s.gridImportKwh)} / {kwh(s.gridExportKwh)}</span>} source="measured" />
            <Tile label="Data completeness" value={pct(s.dataCompleteness)} source="calculated" note="Share of expected 15-min intervals" />
          </div>
          <div style={{ marginTop: 16 }}><EnergyChart title="Daily generation and consumption" data={s.series} /></div>
          <div className="grid two" style={{ marginTop: 16 }}>
            <div className="card">
              <h2>Equipment &amp; integrations</h2>
              <div className="scroll"><table><thead><tr><th>Device</th><th>Make / model</th><th>Integration</th></tr></thead><tbody>
                {s.devices.map((d) => {
                  const a = s.integrations.find((i) => i.deviceId === d.id)?.assessment;
                  return <tr key={d.id}><td>{d.kind.replace('_', ' ')}</td><td>{d.manufacturer}<div className="muted" style={{ fontSize: 12 }}>{d.model}</div></td>
                    <td><Source s={d.integrationStatus === 'simulated' ? 'estimated' : 'unavailable'} label={d.integrationStatus.toUpperCase()} />{a && <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>{a.paths.join(', ')} · vendor access: {a.status}</div>}</td></tr>;
                })}
              </tbody></table></div>
            </div>
            <div className="grid" style={{ alignContent: 'start' }}>
              <div className="card">
                <h2>Alarms</h2>
                {s.alarms.length === 0 ? <p className="muted">No alarms in this period.</p> : <ul style={{ paddingLeft: 18, margin: 0 }}>{s.alarms.map((a) => <li key={a.id} style={{ marginBottom: 8 }}><strong>{a.severity}</strong> — {a.message}<div className="muted" style={{ fontSize: 12 }}>{a.raisedAt.slice(0, 16).replace('T', ' ')} UTC · {a.clearedAt ? 'cleared' : 'open'} · {a.source}</div></li>)}</ul>}
              </div>
              <div className="card">
                <h2>Work orders</h2>
                {s.workOrders.length === 0 ? <p className="muted">None.</p> : <ul style={{ paddingLeft: 18, margin: 0 }}>{s.workOrders.map((w) => <li key={w.id} style={{ marginBottom: 6 }}>{w.title}<div className="muted" style={{ fontSize: 12 }}>{w.kind.replace('_', ' ')} · {w.state}{w.dueOn ? ` · due ${w.dueOn}` : ''}</div></li>)}</ul>}
              </div>
              {rec.data && rec.data.recommendations.length > 0 && (
                <div className="card">
                  <h2>Recommendation <Source s="estimated" /></h2>
                  {rec.data.recommendations.map((x) => <div key={x.title}><strong>{x.title}</strong><p className="muted" style={{ margin: '6px 0 0' }}>{x.rationale}</p></div>)}
                  <p className="notice" style={{ marginTop: 12, marginBottom: 0 }}>Decision support only. Tropos does not control inverters, batteries or chargers{rec.data.chargingSiteId ? ` (linked charging site: ${rec.data.chargingSiteId})` : ''}.</p>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
