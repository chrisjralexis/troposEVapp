// Tropos platform administration screens and payment reconciliation.
// Same card, type and colour system as the Claude Design screens (see AdminForms.tsx); no new visual language.
// Every action goes through the API, which enforces least privilege, the two-person rule and audit.
import { useCallback, useEffect, useState, type ReactNode } from 'react';

export interface ConsoleProps { client: { request: <T = any>(m: 'GET' | 'POST', p: string, b?: unknown) => Promise<T> }; toast: (m: string, tone?: string) => void; userId: string; tenants?: { id: string; name: string }[] }

const card = { background: '#fff', border: '1px solid #D8D5CF', borderRadius: '12px', padding: '18px' } as const;
const h = { font: '600 15px Archivo,sans-serif' } as const;
const sub = { marginTop: '4px', font: '400 12.5px/1.5 Archivo,sans-serif', color: '#6B6E7A' } as const;
const input = { height: '34px', padding: '0 10px', border: '1px solid #D8D5CF', borderRadius: '8px', font: '400 13px Archivo,sans-serif', minWidth: 0, background: '#fff' } as const;
const btn = { height: '32px', padding: '0 12px', border: '1px solid #D8D5CF', background: '#fff', borderRadius: '8px', font: '600 12.5px Archivo,sans-serif', cursor: 'pointer' } as const;
const dark = { ...btn, background: '#174C4F', border: '1px solid #174C4F', color: '#F1F5F3' } as const;
const lbl = { display: 'grid', gap: '4px', font: '500 12px Archivo,sans-serif', color: '#54576A' } as const;
const th = { textAlign: 'left' as const, padding: '7px 8px', font: "500 10px 'JetBrains Mono',monospace", letterSpacing: '.06em', textTransform: 'uppercase' as const, color: '#6B6E7A', borderBottom: '1px solid #EFEDE8' };
const td = { padding: '8px', borderBottom: '1px solid #EFEDE8', font: '400 12.5px/1.45 Archivo,sans-serif', verticalAlign: 'top' as const };
const mono = { font: "400 11.5px 'JetBrains Mono',monospace", color: '#54576A' } as const;
const pill = (bg: string, fg: string) => ({ display: 'inline-block', padding: '2px 8px', borderRadius: '999px', background: bg, color: fg, font: "600 10px 'JetBrains Mono',monospace", letterSpacing: '.05em', whiteSpace: 'nowrap' as const });
const TONE: Record<string, [string, string]> = {
  pending: ['#FDF6E7', '#7A4E06'], approved: ['#E6F4F0', '#0A6E55'], rejected: ['#FDF1EF', '#8E2B20'], expired: ['#F3F1EC', '#6B6E7A'], cancelled: ['#F3F1EC', '#6B6E7A'],
  active: ['#E6F4F0', '#0A6E55'], planned: ['#EEF1FE', '#2B54D8'], ended: ['#F3F1EC', '#6B6E7A'],
  S1: ['#FDF1EF', '#8E2B20'], S2: ['#FDF6E7', '#7A4E06'], S3: ['#EEF1FE', '#2B54D8'], S4: ['#F3F1EC', '#6B6E7A'],
  open: ['#FDF6E7', '#7A4E06'], investigating: ['#FDF6E7', '#7A4E06'], mitigated: ['#EEF1FE', '#2B54D8'], resolved: ['#E6F4F0', '#0A6E55'], closed: ['#F3F1EC', '#6B6E7A'],
  critical: ['#FDF1EF', '#8E2B20'], high: ['#FDF1EF', '#8E2B20'], warning: ['#FDF6E7', '#7A4E06'], info: ['#F3F1EC', '#6B6E7A'],
  done: ['#E6F4F0', '#0A6E55'], failed: ['#FDF1EF', '#8E2B20'], dead: ['#FDF1EF', '#8E2B20'], running: ['#EEF1FE', '#2B54D8'], queued: ['#F3F1EC', '#6B6E7A'],
  balanced: ['#E6F4F0', '#0A6E55'], exceptions: ['#FDF1EF', '#8E2B20'],
};
const Pill = ({ k, children }: { k: string; children?: ReactNode }) => { const [bg, fg] = TONE[k] ?? ['#F3F1EC', '#54576A']; return <span style={pill(bg, fg)}>{children ?? k.toUpperCase()}</span>; };
const t16 = (iso: string | null | undefined) => (iso ? iso.slice(0, 16).replace('T', ' ') : '—');
const errText = (e: unknown) => (e as any)?.body?.error?.message ?? (e as any)?.message ?? 'Request failed';

function useLoad<T>(client: ConsoleProps['client'], path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => { if (!path) return; setErr(null); client.request<T>('GET', path).then(setData, (e) => setErr(errText(e))); }, [client, path]);
  useEffect(load, [load]);
  return [data, load, err] as const;
}

function Table({ cols, rows, empty, label }: { cols: string[]; rows: ReactNode[][]; empty: string; label: string }) {
  return (
    <div style={{ marginTop: '12px', overflowX: 'auto' }}>
      <table aria-label={label} style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr>{cols.map((c) => <th key={c} scope="col" style={th}>{c}</th>)}</tr></thead>
        <tbody>
          {rows.length ? rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} style={td}>{c}</td>)}</tr>)
            : <tr><td colSpan={cols.length} style={{ ...td, color: '#6B6E7A' }}>{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
const Loading = ({ err }: { err: string | null }) => <div role={err ? 'alert' : 'status'} style={{ ...sub, marginTop: '12px', color: err ? '#8E2B20' : '#6B6E7A' }}>{err ? `Could not load: ${err}` : 'Loading…'}</div>;
const Wrap = ({ children }: { children: ReactNode }) => <div data-testid="console" style={{ maxWidth: '1080px', display: 'flex', flexDirection: 'column', gap: '14px' }}>{children}</div>;

// ── Approvals and support access ───────────────────────────────────────────────────────────
const GRANTABLE = ['sites.read', 'chargers.read', 'sessions.read', 'vehicles.read', 'energy.read', 'workorders.read', 'reports.tenant', 'support.manage', 'payments.refund'];

export function PlatformApprovals({ client, toast, userId, tenants = [] }: ConsoleProps) {
  const [ap, reloadAp, apErr] = useLoad<{ data: any[] }>(client, '/v1/platform/approvals');
  const [gr, reloadGr, grErr] = useLoad<{ data: any[] }>(client, '/v1/platform/access-grants');
  const [f, setF] = useState({ tenantId: tenants.find((t) => !t.id.startsWith('ten_platform'))?.id ?? '', reason: '', minutes: 60, perms: ['sites.read'] as string[] });
  const [busy, setBusy] = useState('');
  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try { await fn(); toast(ok); reloadAp(); reloadGr(); } catch (e) { toast(errText(e), 'warn'); } finally { setBusy(''); }
  };
  const decide = (id: string, decision: 'approve' | 'reject') => {
    const note = window.prompt(decision === 'approve' ? 'Approval note (what you checked):' : 'Reason for rejection:');
    if (!note || note.trim().length < 3) return;
    void run(id, () => client.request('POST', `/v1/platform/approvals/${id}/decide`, { decision, note }), decision === 'approve' ? 'Approved.' : 'Rejected.');
  };
  const describe = (a: any) => a.kind === 'support_access' ? `${(a.payload?.permissions ?? []).join(', ')} for ${a.payload?.durationMinutes ?? '—'} min`
    : a.kind === 'retention_shorten' ? `${a.payload?.dataClass} → ${a.payload?.retainDays} days` : a.kind === 'territory_activate' ? `activate ${a.payload?.territoryCode}` : '';
  return (
    <Wrap>
      <div style={card}>
        <div style={h}>Pending decisions</div>
        <div style={sub}>Two-person rule: you cannot decide a request you raised. Support access is time-boxed (max 8 h), limited to the listed permissions, and visible to the customer's administrator.</div>
        {!ap ? <Loading err={apErr} /> : <Table label="Approval requests" cols={['Requested', 'Kind', 'Organisation', 'Detail', 'Reason', 'State', '']}
          empty="No approval requests." rows={ap.data.map((a) => [
            <span style={mono}>{t16(a.requestedAt)}</span>, a.kind.replace(/_/g, ' '), a.tenantId ?? '—', describe(a), a.reason, <Pill k={a.state} />,
            a.state === 'pending' && a.requestedBy !== userId
              ? <span style={{ display: 'flex', gap: '6px' }}><button style={dark} disabled={busy === a.id} onClick={() => decide(a.id, 'approve')}>Approve</button><button style={btn} disabled={busy === a.id} onClick={() => decide(a.id, 'reject')}>Reject</button></span>
              : a.state === 'pending' ? <span style={sub}>Awaiting a second admin</span> : <span style={mono}>{a.decidedBy ?? ''}</span>,
          ])} />}
      </div>
      <div style={card}>
        <div style={h}>Request support access</div>
        <div style={sub}>Platform administrators have no standing access to customer data. Ask for exactly what the support case needs.</div>
        <form onSubmit={(e) => { e.preventDefault(); void run('req', () => client.request('POST', '/v1/platform/approvals', { kind: 'support_access', tenantId: f.tenantId, reason: f.reason, permissions: f.perms, durationMinutes: f.minutes }), 'Request raised. Another administrator or the customer must approve it.'); }}
          style={{ marginTop: '12px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: '10px', alignItems: 'end' }}>
          <label style={lbl}>Organisation<select style={input} value={f.tenantId} onChange={(e) => setF({ ...f, tenantId: e.target.value })}>{tenants.filter((t) => t.id !== 'ten_platform').map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
          <label style={lbl}>Duration (minutes, max 480)<input style={input} type="number" min={15} max={480} value={f.minutes} onChange={(e) => setF({ ...f, minutes: Number(e.target.value) })} /></label>
          <label style={{ ...lbl, gridColumn: '1 / -1' }}>Reason (support case, what you need to check)<input style={input} required minLength={10} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></label>
          <fieldset style={{ gridColumn: '1 / -1', border: '1px solid #EFEDE8', borderRadius: '8px', padding: '8px 10px', display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
            <legend style={{ ...lbl, padding: '0 4px' }}>Permissions</legend>
            {GRANTABLE.map((p) => <label key={p} style={{ font: '400 12.5px Archivo,sans-serif', display: 'flex', gap: '5px', alignItems: 'center' }}><input type="checkbox" checked={f.perms.includes(p)} onChange={(e) => setF({ ...f, perms: e.target.checked ? [...f.perms, p] : f.perms.filter((x) => x !== p) })} />{p}</label>)}
          </fieldset>
          <div><button type="submit" style={dark} disabled={busy === 'req' || !f.perms.length || f.reason.length < 10}>Raise request</button></div>
        </form>
      </div>
      <div style={card}>
        <div style={h}>Support access grants</div>
        {!gr ? <Loading err={grErr} /> : <Table label="Support access grants" cols={['Organisation', 'Grantee', 'Permissions', 'Window', 'State', '']}
          empty="No grants." rows={gr.data.map((g) => [g.tenantId, g.grantee, <span style={mono}>{(g.permissions ?? []).join(', ')}</span>, <span style={mono}>{t16(g.startsAt)} → {t16(g.expiresAt)}</span>,
            <Pill k={g.active ? 'active' : 'ended'} />, g.active ? <button style={btn} disabled={busy === g.id} onClick={() => void run(g.id, () => client.request('POST', `/v1/platform/access-grants/${g.id}/revoke`, {}), 'Access revoked.')}>Revoke now</button> : null])} />}
      </div>
    </Wrap>
  );
}

// ── Incidents, security events and audit integrity ─────────────────────────────────────────
export function PlatformIncidents({ client, toast }: ConsoleProps) {
  const [inc, reloadInc, incErr] = useLoad<{ data: any[] }>(client, '/v1/platform/incidents');
  const [sev, , sevErr] = useLoad<{ data: any[] }>(client, '/v1/platform/security-events');
  const [f, setF] = useState({ title: '', severity: 'S3', note: '' });
  const [verify, setVerify] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast(ok); reloadInc(); } catch (e) { toast(errText(e), 'warn'); } };
  const update = (id: string, status: string) => {
    const note = window.prompt(`Note for moving the incident to "${status}":`);
    if (note && note.trim().length >= 3) void run(() => client.request('POST', `/v1/platform/incidents/${id}/update`, { status, note }), 'Incident updated.');
  };
  const NEXT: Record<string, string> = { open: 'mitigated', mitigated: 'resolved' };
  return (
    <Wrap>
      <div style={card}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '10px', alignItems: 'baseline' }}>
          <div style={h}>Incidents</div>
          <button style={btn} onClick={() => client.request<any>('GET', '/v1/platform/audit/verify').then((r) => setVerify(r.ok ? `Audit chain verified: ${r.seals} seals covering ${r.events} events intact.` : `Audit chain FAILED at seal ${r.brokenSealId}: ${r.reason}. Escalate as S1.`), (e) => setVerify(errText(e)))}>Verify audit chain</button>
        </div>
        {verify ? <div role="status" style={{ ...sub, marginTop: '8px' }}>{verify}</div> : null}
        {!inc ? <Loading err={incErr} /> : <Table label="Incidents" cols={['Opened', 'Severity', 'Title', 'Status', 'Latest', '']} empty="No incidents recorded."
          rows={inc.data.map((i) => [<span style={mono}>{t16(i.openedAt)}</span>, <Pill k={i.severity} />, i.title, <Pill k={i.status} />,
            <span style={sub}>{(i.timeline ?? []).at(-1)?.body ?? '—'}</span>,
            NEXT[i.status] ? <button style={btn} onClick={() => update(i.id, NEXT[i.status]!)}>Mark {NEXT[i.status]}</button> : null])} />}
        <form onSubmit={(e) => { e.preventDefault(); void run(() => client.request('POST', '/v1/platform/incidents', f), 'Incident opened.').then(() => setF({ title: '', severity: 'S3', note: '' })); }}
          style={{ marginTop: '14px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: '10px', alignItems: 'end' }}>
          <label style={{ ...lbl, gridColumn: 'span 2' }}>Title<input style={input} required minLength={5} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
          <label style={lbl}>Severity<select style={input} value={f.severity} onChange={(e) => setF({ ...f, severity: e.target.value })}>{['S1', 'S2', 'S3', 'S4'].map((s) => <option key={s}>{s}</option>)}</select></label>
          <label style={{ ...lbl, gridColumn: '1 / -1' }}>What is happening and who is affected<input style={input} required minLength={10} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
          <div><button type="submit" style={dark}>Open incident</button></div>
        </form>
      </div>
      <div style={card}>
        <div style={h}>Security events</div>
        <div style={sub}>Client addresses are stored as keyed hashes. Thresholds raise alerts automatically; this list is the evidence trail.</div>
        {!sev ? <Loading err={sevErr} /> : <Table label="Security events" cols={['When', 'Severity', 'Event', 'User', 'Organisation', 'Source']} empty="No security events."
          rows={sev.data.slice(0, 100).map((e) => [<span style={mono}>{t16(e.at)}</span>, <Pill k={e.severity} />, e.kind, e.userId ?? '—', e.tenantId ?? '—', <span style={mono}>{e.source ? String(e.source).slice(0, 10) : '—'}</span>])} />}
      </div>
    </Wrap>
  );
}

// ── Territories (versioned regional configuration) ─────────────────────────────────────────
export function PlatformTerritories({ client, toast }: ConsoleProps) {
  const [list, reload, err] = useLoad<{ data: any[] }>(client, '/v1/territories');
  const [code, setCode] = useState<string | null>(null);
  const [hist, reloadHist, histErr] = useLoad<any>(client, code ? `/v1/platform/territories/${code}/history` : null);
  const activate = async (c: string) => {
    const reason = window.prompt(`Why should ${c} go live? (A second administrator must approve.)`);
    if (!reason || reason.trim().length < 10) return;
    try { await client.request('POST', '/v1/platform/approvals', { kind: 'territory_activate', territoryCode: c, reason }); toast('Activation requested. A second administrator must approve it under Approvals.'); reload(); reloadHist(); }
    catch (e) { toast(errText(e), 'warn'); }
  };
  return (
    <Wrap>
      <div style={card}>
        <div style={h}>Territories</div>
        <div style={sub}>Currency, time zone, tax and emission factor per territory. Every change is a version with a reason. Values come from cited sources and are not legal or tax advice.</div>
        {!list ? <Loading err={err} /> : <Table label="Territories" cols={['Code', 'Territory', 'Status', 'Currency', 'Time zone', 'VAT', 'Emission factor', 'Version', '']} empty="No territories."
          rows={list.data.map((t) => [<b>{t.code}</b>, t.name, <Pill k={t.status} />, t.currency, <span style={mono}>{t.timezone} (UTC{t.utcOffsetHours == null ? ' —' : t.utcOffsetHours >= 0 ? `+${t.utcOffsetHours}` : t.utcOffsetHours})</span>,
            <span>{(t.vatRate * 100).toFixed(2)}%{t.vatVerified ? '' : <span style={{ ...sub, display: 'block' }}>not verified</span>}</span>, <span style={mono}>{t.emissionFactorId ?? '—'}</span>, `v${t.configVersion}`,
            <button style={btn} aria-expanded={code === t.code} onClick={() => setCode(code === t.code ? null : t.code)}>{code === t.code ? 'Hide history' : 'History'}</button>])} />}
      </div>
      {code ? (
        <div style={card}>
          <div style={h}>{code} · configuration history</div>
          {!hist ? <Loading err={histErr} /> : (
            <>
              <div style={{ ...sub, marginTop: '8px' }}>{hist.readiness.length ? <>Not ready to go live: {hist.readiness.join('; ')}.</> : hist.territory.status === 'active' ? 'Active.' : 'Ready for activation.'}</div>
              {hist.territory.status === 'planned' && !hist.readiness.length ? <button style={{ ...dark, marginTop: '10px' }} onClick={() => void activate(code)}>Request activation</button> : null}
              <Table label={`${code} versions`} cols={['Version', 'When', 'By', 'Reason', 'Currency / VAT / factor']} empty="No versions."
                rows={hist.versions.map((v: any) => [`v${v.version}`, <span style={mono}>{t16(v.changedAt)}</span>, v.changedBy ?? 'migration', v.reason,
                  <span style={mono}>{v.snapshot.currency} · {(Number(v.snapshot.vat_rate_bps) / 100).toFixed(2)}% · {v.snapshot.emission_factor_id ?? '—'}</span>])} />
            </>
          )}
        </div>
      ) : null}
    </Wrap>
  );
}

// ── Integrations and background jobs ──────────────────────────────────────────────────────
export function PlatformIntegrations({ client }: ConsoleProps) {
  const [ints, , iErr] = useLoad<{ data: any[] }>(client, '/v1/platform/integrations');
  const [jobs, reloadJobs, jErr] = useLoad<{ data: any[] }>(client, '/v1/platform/jobs?state=dead,queued');
  return (
    <Wrap>
      <div style={card}>
        <div style={h}>Vendor connections</div>
        <div style={sub}>Read-only energy connectors across organisations. Credentials are referenced by name and never shown. Connectors waiting for an official specification cannot be enabled in production.</div>
        {!ints ? <Loading err={iErr} /> : <Table label="Vendor connections" cols={['Organisation', 'Adapter', 'Mode', 'Status', 'Last success', 'Failures', 'Last error']} empty="No vendor connections registered."
          rows={ints.data.map((c) => [c.tenant, <span style={mono}>{c.adapter}</span>, c.mode, <Pill k={c.enabled ? 'active' : 'ended'}>{String(c.status).toUpperCase()}</Pill>, <span style={mono}>{t16(c.lastSuccessAt)}</span>, String(c.consecutiveFailures), <span style={sub}>{c.lastError ?? '—'}</span>])} />}
      </div>
      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px' }}><div style={h}>Dead and waiting background jobs</div><button style={btn} onClick={reloadJobs}>Refresh</button></div>
        {!jobs ? <Loading err={jErr} /> : <Table label="Background jobs" cols={['Job', 'Kind', 'State', 'Attempts', 'Run at', 'Last error']} empty="No dead or waiting jobs."
          rows={jobs.data.map((j) => [`#${j.id}`, <span style={mono}>{j.kind}</span>, <Pill k={j.state} />, `${j.attempts}/${j.maxAttempts}`, <span style={mono}>{t16(j.runAt)}</span>, <span style={sub}>{j.lastError ?? '—'}</span>])} />}
      </div>
    </Wrap>
  );
}

// ── Payment reconciliation (charge operator) ───────────────────────────────────────────────
export function PaymentReconciliation({ client, tenants = [] }: ConsoleProps) {
  const [tenantId, setTenantId] = useState(tenants[0]?.id ?? '');
  const [date, setDate] = useState(new Date(Date.now() - 86_400_000).toISOString().slice(0, 10));
  const [r, reload, err] = useLoad<any>(client, tenantId ? `/v1/payments/reconciliation?date=${date}&tenantId=${tenantId}` : null);
  const ex = r ? [...r.missingAtProvider.map((x: any) => ['Missing at provider', { ...x, troposMinor: x.amountMinor }]), ...r.missingInTropos.map((x: any) => ['Missing in Tropos', { ...x, providerMinor: x.amountMinor }]), ...r.amountMismatches.map((x: any) => ['Amount mismatch', x]), ...r.refundMismatches.map((x: any) => ['Refund mismatch', x])] : [];
  return (
    <Wrap>
      <div style={card}>
        <div style={h}>Payment reconciliation</div>
        <div style={sub}>Compares Tropos payments and refunds with the provider's settlement records for one day. Exceptions need a person to resolve them; nothing is corrected automatically. Live payments are disabled in this environment.</div>
        <div style={{ marginTop: '12px', display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'end' }}>
          {tenants.length > 1 ? <label style={lbl}>Organisation<select style={input} value={tenantId} onChange={(e) => setTenantId(e.target.value)}>{tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label> : null}
          <label style={lbl}>Settlement day<input style={input} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <button style={btn} onClick={reload}>Run</button>
        </div>
        {!tenantId ? <div style={{ ...sub, marginTop: '12px' }}>No organisation with refund rights.</div> : !r ? <Loading err={err} /> : (
          <>
            <div style={{ marginTop: '12px', display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
              <Pill k={r.balanced ? 'balanced' : 'exceptions'} />
              <span style={sub}>Provider <span style={mono}>{r.provider}</span>{r.simulated ? ' (sandbox)' : ''} · {r.matched} matched · {ex.length} exception{ex.length === 1 ? '' : 's'}</span>
            </div>
            <Table label="Reconciliation exceptions" cols={['Exception', 'Reference', 'Tropos', 'Provider']} empty="No exceptions for this day."
              rows={ex.map(([kind, x]: any) => [kind, <span style={mono}>{x.paymentId ?? x.providerRef ?? '—'}</span>, x.troposMinor != null ? (x.troposMinor / 100).toFixed(2) : '—', x.providerMinor != null ? (x.providerMinor / 100).toFixed(2) : '—'])} />
          </>
        )}
      </div>
    </Wrap>
  );
}
