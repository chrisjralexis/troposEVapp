// Tropos Energy — asset-management panels added in Phase 3 (documents, maintenance, alarms,
// equipment history, site onboarding, report schedules). Same card/pill/type system as the design.
import { useEffect, useState, type ReactNode } from 'react';

type Client = { request: <T = any>(m: 'GET' | 'POST', p: string, b?: unknown) => Promise<T> };
type Act = (key: string, fn: () => Promise<unknown>, ok: string) => Promise<void>;

export const card = { background: '#fff', border: '1px solid #E4E2DD', borderRadius: '14px', padding: '16px' } as const;
export const h2 = { margin: '0 0 4px', font: '600 16px Archivo,sans-serif' } as const;
export const note = { margin: '0 0 12px', font: '400 12.5px/1.5 Archivo,sans-serif', color: '#6B6E7A' } as const;
export const btn = { minHeight: '30px', padding: '0 11px', border: '1px solid #D8D5CF', borderRadius: '8px', background: '#fff', color: '#14151A', font: '600 12px Archivo,sans-serif', cursor: 'pointer' } as const;
export const dark = { ...btn, minHeight: '34px', background: '#174C4F', border: '1px solid #174C4F', color: '#F6F5F2', fontSize: '12.5px' } as const;
export const input = { minHeight: '34px', padding: '0 10px', border: '1px solid #D8D5CF', borderRadius: '8px', font: '400 13px Archivo,sans-serif', background: '#fff', minWidth: 0 } as const;
export const lbl = { display: 'grid', gap: '4px', font: '500 12px Archivo,sans-serif', color: '#54576A' } as const;
export const meta = { marginTop: '2px', font: '400 12px Archivo,sans-serif', color: '#6B6E7A' } as const;
export const pill = (bg: string, fg: string) => ({ flex: 'none' as const, padding: '2px 8px', borderRadius: '999px', background: bg, color: fg, font: "500 11px 'JetBrains Mono',monospace" });
export const row = { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', padding: '8px 0', borderTop: '1px solid #F3F1EC' } as const;

export function useJson<T>(client: Client, path: string | null, deps: unknown[]): [T | null, () => void] {
  const [d, setD] = useState<T | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => { if (!path) return; let on = true; client.request<T>('GET', path).then((x) => on && setD(x)).catch(() => on && setD(null)); return () => { on = false; }; }, [path, n, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return [d, () => setN((x) => x + 1)];
}

export function PeriodChips({ value, onPick }: { value: string; onPick: (b: string) => void }) {
  const opts = [['hour', '48 h'], ['day', '30 days'], ['month', '12 months'], ['year', 'Years']];
  return (
    <div role="group" aria-label="Time resolution" style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
      {opts.map(([k, l]) => <button key={k} onClick={() => onPick(k!)} aria-pressed={value === k} style={{ ...btn, minHeight: '36px', borderRadius: '10px', background: value === k ? '#101116' : '#fff', color: value === k ? '#fff' : '#54576A', borderColor: value === k ? '#101116' : '#D8D5CF' }}>{l}</button>)}
    </div>
  );
}

export function SiteForm({ mode, initial, onSave, onCancel, tenants }: { mode: 'create' | 'edit'; initial?: Record<string, string>; tenants?: { id: string; name: string }[]; onSave: (f: Record<string, string>) => void; onCancel: () => void }) {
  const [f, setF] = useState<Record<string, string>>(initial ?? { id: 'esite_', segment: 'commercial', parish: 'St. George', refYieldPerDay: '4.4', tenantId: tenants?.[0]?.id ?? '' });
  const set = (k: string) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const parishes = ['St. George', 'St. David', 'St. Andrew', 'St. Patrick', 'St. Mark', 'St. John', 'Carriacou', 'Petite Martinique'];
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(f); }} style={{ ...card, marginTop: '16px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,170px),1fr))', gap: '10px', alignItems: 'end' }}>
      <h2 style={{ ...h2, gridColumn: '1 / -1' }}>{mode === 'create' ? 'Register a client site' : 'Edit site'}</h2>
      {mode === 'create' ? (<>
        <label style={lbl}>Client organisation<select value={f.tenantId} onChange={set('tenantId')} style={input}>{(tenants ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <label style={lbl}>Portfolio name<input required minLength={2} value={f.portfolio ?? ''} onChange={set('portfolio')} style={input} /></label>
        <label style={lbl}>Site id<input required pattern="esite_[a-z0-9_]{3,40}" value={f.id} onChange={set('id')} style={input} /></label>
        <label style={lbl}>Segment<select value={f.segment} onChange={set('segment')} style={input}>{['residential', 'commercial', 'industrial', 'utility'].map((s) => <option key={s}>{s}</option>)}</select></label>
        <label style={lbl}>Parish<select value={f.parish} onChange={set('parish')} style={input}>{parishes.map((p) => <option key={p}>{p}</option>)}</select></label>
        <label style={lbl}>Latitude<input required inputMode="decimal" value={f.lat ?? ''} onChange={set('lat')} style={input} /></label>
        <label style={lbl}>Longitude<input required inputMode="decimal" value={f.lng ?? ''} onChange={set('lng')} style={input} /></label>
        <label style={lbl}>Commissioned on (blank = planned)<input type="date" value={f.commissionedOn ?? ''} onChange={set('commissionedOn')} style={input} /></label>
      </>) : null}
      <label style={lbl}>Site name<input required minLength={3} value={f.name ?? ''} onChange={set('name')} style={input} /></label>
      <label style={lbl}>DC capacity (kWp)<input required inputMode="decimal" value={f.dcKwp ?? ''} onChange={set('dcKwp')} style={input} /></label>
      <label style={lbl}>Reference yield (kWh/kWp/day)<input inputMode="decimal" value={f.refYieldPerDay ?? ''} onChange={set('refYieldPerDay')} style={input} /></label>
      <span style={{ display: 'flex', gap: '8px' }}><button type="submit" style={dark}>Save</button><button type="button" onClick={onCancel} style={btn}>Cancel</button></span>
    </form>
  );
}

export function DocumentsCard({ client, siteId, canWrite, act, download, upload }: { client: Client; siteId: string; canWrite: boolean; act: Act; download: (id: string, name: string) => void; upload: (file: File, kind: string) => Promise<unknown> }) {
  const [docs, reload] = useJson<{ data: any[] }>(client, `/v1/documents?ownerType=energy_site&ownerId=${siteId}`, []);
  const [kind, setKind] = useState('datasheet');
  const kinds = [['datasheet', 'Technical datasheet'], ['commissioning_report', 'Commissioning report'], ['sld', 'Single-line diagram'], ['thermal_image', 'Thermal drone inspection'], ['power_quality_report', 'Power-quality report'], ['photo', 'Maintenance photograph'], ['warranty', 'Warranty document']];
  return (
    <div style={card}>
      <h2 style={h2}>Documents</h2>
      <p style={note}>Stored privately and served only through Tropos after a permission check. PDF, PNG, JPEG, WebP or CSV, up to 15 MB. The file content must match its type.</p>
      {canWrite ? (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'end', marginBottom: '10px' }}>
          <label style={lbl}>Type<select value={kind} onChange={(e) => setKind(e.target.value)} style={input}>{kinds.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label style={{ ...lbl }}>File<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.csv" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { await upload(f, kind); reload(); e.target.value = ''; } }} style={{ font: '400 12.5px Archivo,sans-serif' }} /></label>
        </div>
      ) : null}
      {!docs?.data.length ? <p style={{ margin: 0, font: '400 13px Archivo,sans-serif', color: '#6B6E7A' }}>No documents yet.</p> : null}
      {(docs?.data ?? []).map((d) => (
        <div key={d.id} style={row}>
          <div style={{ minWidth: 0 }}><div style={{ font: '500 13px Archivo,sans-serif', wordBreak: 'break-word' }}>{d.filename ?? d.kind}</div><div style={meta}>{String(d.kind).replace(/_/g, ' ')} · {d.sizeBytes == null ? 'metadata only' : `${Math.ceil(d.sizeBytes / 1024)} KB`} · {String(d.createdAt).slice(0, 10)}</div></div>
          <span style={{ display: 'flex', gap: '6px' }}>
            {d.state === 'stored' ? <button onClick={() => download(d.id, d.filename ?? 'document')} style={btn}>Download</button> : <span style={pill('#F3F1EC', '#6B6E7A')}>NOT STORED</span>}
            {canWrite ? <button onClick={() => act('doc-' + d.id, () => client.request('POST', `/v1/documents/${d.id}/delete`, {}), 'Document removed.').then(reload)} style={btn}>Remove</button> : null}
          </span>
        </div>
      ))}
    </div>
  );
}

export function MaintenanceCard({ client, siteId, devices, workOrders, canWrite, act }: { client: Client; siteId: string; devices: { id: string; label: string }[]; workOrders: { id: string; title: string; state: string }[]; canWrite: boolean; act: Act }) {
  const [plans, reload] = useJson<{ data: any[] }>(client, `/v1/maintenance/plans?energySiteId=${siteId}`, []);
  const [f, setF] = useState<Record<string, string>>({ kind: 'preventive', everyDays: '90', firstDueOn: new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10) });
  const [open, setOpen] = useState(false);
  const openWos = workOrders.filter((w) => w.state !== 'DONE' && w.state !== 'CANCELLED');
  const set = (k: string) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <div style={card}>
      <h2 style={h2}>Preventive maintenance</h2>
      <p style={note}>Plans create work orders seven days before each due date. Only people allowed to work on this site can be assigned.</p>
      {!plans?.data.length ? <p style={{ margin: '0 0 8px', font: '400 13px Archivo,sans-serif', color: '#6B6E7A' }}>No plans.</p> : null}
      {(plans?.data ?? []).map((p) => (
        <div key={p.id} style={row}>
          <div><div style={{ font: '500 13px Archivo,sans-serif' }}>{p.title}</div><div style={meta}>{String(p.kind).replace('_', ' ')} · every {p.everyDays} days · next due {p.nextDueOn}</div></div>
          <span style={p.active ? pill('#E6F4F0', '#0A6E55') : pill('#F3F1EC', '#6B6E7A')}>{p.active ? 'ACTIVE' : 'STOPPED'}</span>
        </div>
      ))}
      {canWrite ? (open ? (
        <form onSubmit={(e) => { e.preventDefault(); void act('plan', () => client.request('POST', '/v1/maintenance/plans', { energySiteId: siteId, kind: f.kind, title: f.title, everyDays: Number(f.everyDays), firstDueOn: f.firstDueOn, ...(f.deviceId ? { deviceId: f.deviceId } : {}) }), 'Maintenance plan created.').then(() => { setOpen(false); reload(); }); }}
          style={{ marginTop: '10px', display: 'grid', gap: '8px' }}>
          <label style={lbl}>Title<input required minLength={3} value={f.title ?? ''} onChange={set('title')} style={input} /></label>
          <label style={lbl}>Type<select value={f.kind} onChange={set('kind')} style={input}>{[['preventive', 'Preventive'], ['inspection', 'Inspection'], ['thermal_drone', 'Thermal drone'], ['power_quality', 'Power quality']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label style={lbl}>Equipment<select value={f.deviceId ?? ''} onChange={set('deviceId')} style={input}><option value="">Whole site</option>{devices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
          <label style={lbl}>Every (days)<input type="number" min={7} max={1825} value={f.everyDays} onChange={set('everyDays')} style={input} /></label>
          <label style={lbl}>First due<input type="date" value={f.firstDueOn} onChange={set('firstDueOn')} style={input} /></label>
          <span style={{ display: 'flex', gap: '8px' }}><button type="submit" style={dark}>Create plan</button><button type="button" onClick={() => setOpen(false)} style={btn}>Cancel</button></span>
        </form>
      ) : <button onClick={() => setOpen(true)} style={{ ...btn, marginTop: '8px' }}>New maintenance plan</button>) : null}
      {canWrite && openWos.length ? <Assign client={client} workOrders={openWos} act={act} /> : null}
    </div>
  );
}

function Assign({ client, workOrders, act }: { client: Client; workOrders: { id: string; title: string }[]; act: Act }) {
  const [wo, setWo] = useState(workOrders[0]?.id ?? '');
  const [people, reload] = useJson<{ data: { userId: string; name: string; role: string }[] }>(client, wo ? `/v1/work-orders/${wo}/assignees` : null, []);
  void reload;
  return (
    <div style={{ marginTop: '14px' }}>
      <div style={{ font: '600 13px Archivo,sans-serif' }}>Assign a technician</div>
      <div style={{ marginTop: '8px', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'end' }}>
        <label style={lbl}>Work order<select value={wo} onChange={(e) => setWo(e.target.value)} style={input}>{workOrders.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}</select></label>
        <label style={lbl}>Technician<select id="assignee" defaultValue="" style={input}><option value="">Choose…</option>{(people?.data ?? []).map((p) => <option key={p.userId} value={p.userId}>{p.name} · {p.role.replace(/_/g, ' ')}</option>)}</select></label>
        <button onClick={() => { const v = (document.getElementById('assignee') as HTMLSelectElement | null)?.value; if (v) void act('assign', () => client.request('POST', `/v1/work-orders/${wo}/assign`, { assigneeUserId: v }), 'Technician assigned.'); }} style={dark}>Assign</button>
      </div>
    </div>
  );
}

export function AlarmActions({ client, siteId, alarms, canWrite, act }: { client: Client; siteId: string; alarms: { id: string; message: string; severity: string; open: boolean; deviceId: string | null }[]; canWrite: boolean; act: Act }) {
  const open = alarms.filter((a) => a.open);
  if (!canWrite || !open.length) return null;
  return (
    <div style={card}>
      <h2 style={h2}>Open alarms — actions</h2>
      {open.map((a) => (
        <div key={a.id} style={row}>
          <div style={{ minWidth: 0, font: '500 13px/1.45 Archivo,sans-serif' }}>{a.message}</div>
          <span style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <button onClick={() => act('ack-' + a.id, () => client.request('POST', `/v1/alarms/${a.id}/acknowledge`, {}), 'Alarm acknowledged.')} style={btn}>Acknowledge</button>
            <button onClick={() => act('wo-' + a.id, () => client.request('POST', '/v1/work-orders', { energySiteId: siteId, kind: 'corrective', title: `Investigate: ${a.message}`.slice(0, 200), alarmId: a.id, ...(a.deviceId ? { deviceId: a.deviceId } : {}) }), 'Corrective work order raised from the alarm.')} style={btn}>Raise work order</button>
          </span>
        </div>
      ))}
    </div>
  );
}

export function HistoryCard({ client, devices }: { client: Client; devices: { id: string; label: string }[] }) {
  const [dev, setDev] = useState(devices[0]?.id ?? '');
  const [hist] = useJson<{ events: { at: string; type: string; title: string; detail: string }[] }>(client, dev ? `/v1/energy/devices/${dev}/history` : null, []);
  const col: Record<string, [string, string]> = { work_order: ['#EEF1FE', '#2B54D8'], alarm: ['#FDF1EF', '#8E2B20'], document: ['#F3F1EC', '#54576A'] };
  return (
    <div style={card}>
      <h2 style={h2}>Equipment service history</h2>
      <label style={{ ...lbl, marginBottom: '8px' }}>Equipment<select value={dev} onChange={(e) => setDev(e.target.value)} style={input}>{devices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
      {!hist?.events.length ? <p style={{ margin: 0, font: '400 13px Archivo,sans-serif', color: '#6B6E7A' }}>No service events recorded.</p> : null}
      {(hist?.events ?? []).slice(0, 12).map((e, i) => (
        <div key={i} style={row}>
          <div style={{ minWidth: 0 }}><div style={{ font: '500 13px/1.45 Archivo,sans-serif' }}>{e.title}</div><div style={meta}>{String(e.at).slice(0, 10)} · {e.detail}</div></div>
          <span style={pill(...(col[e.type] ?? col.document!))}>{e.type.replace('_', ' ').toUpperCase()}</span>
        </div>
      ))}
    </div>
  );
}

const REPORT_KINDS = [
  { kind: 'annual', label: 'Annual review' },
  { kind: 'maintenance', label: 'Maintenance & reliability' },
  { kind: 'inspection', label: 'Inspection report' },
] as const;

export function ScheduleReport({ client, siteId, canWrite, act }: { client: Client; siteId: string; canWrite: boolean; act: Act }) {
  const [s, reload] = useJson<{ data: { id: string; cadence: string; kind?: string; nextRunOn: string }[] }>(client, `/v1/reports/schedules?energySiteId=${siteId}`, []);
  const [busy, setBusy] = useState('');
  // Other report kinds open as print-ready HTML (Print → Save as PDF). Delivery is download only.
  const open = async (kind: string) => {
    setBusy(kind);
    try {
      const html = await client.request<string>('GET', `/v1/energy/sites/${siteId}/report?kind=${kind}`);
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } finally { setBusy(''); }
  };
  const has = (cadence: string) => (s?.data ?? []).some((x) => x.cadence === cadence);
  return (
    <div style={{ marginTop: '12px' }}>
      <div role="group" aria-label="Other client reports" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        {REPORT_KINDS.map((k) => <button key={k.kind} onClick={() => void open(k.kind)} disabled={busy === k.kind} aria-busy={busy === k.kind} style={btn}>{busy === k.kind ? 'Preparing…' : k.label}</button>)}
      </div>
      {(s?.data ?? []).map((x) => <div key={x.id} style={meta}>Scheduled {x.cadence} {x.kind && x.kind !== 'performance' ? `${x.kind} ` : ''}report · next on {x.nextRunOn} (stored under Documents; email delivery disabled)</div>)}
      {canWrite && !has('monthly') ? <button onClick={() => void act('sched', () => client.request('POST', '/v1/reports/schedules', { energySiteId: siteId, cadence: 'monthly' }), 'Monthly report scheduled.').then(reload)} style={{ ...btn, marginTop: '6px', marginRight: '6px' }}>Schedule monthly report</button> : null}
      {canWrite && !has('annual') ? <button onClick={() => void act('sched-annual', () => client.request('POST', '/v1/reports/schedules', { energySiteId: siteId, cadence: 'annual', kind: 'annual' }), 'Annual review scheduled.').then(reload)} style={{ ...btn, marginTop: '6px' }}>Schedule annual review</button> : null}
    </div>
  );
}

export function Stack({ children }: { children: ReactNode }) { return <div style={{ marginTop: '12px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,360px),1fr))', gap: '12px' }}>{children}</div>; }
