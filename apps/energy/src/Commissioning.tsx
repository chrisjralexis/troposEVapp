// C.9.4.4: commissioning checklist and operational acceptance for a facility. Results come from the commissioning
// engineer; Tropos records them and enforces the rules (every item answered before submission, no failed item at
// acceptance, a different person accepts). Nothing here marks a facility operating by itself.
import { useEffect, useState } from 'react';
import { card } from './EnergyExtras';

type Fetcher = (path: string, init?: RequestInit) => Promise<Response>;
type Item = { key: string; label: string; result: 'pass' | 'fail' | 'not_applicable' | 'not_tested'; note: string | null };
type Rec = { id: string; status: 'draft' | 'submitted' | 'accepted' | 'rejected'; items: Item[]; summary: { pass: number; fail: number; notApplicable: number; notTested: number };
  preparedAt: string | null; submittedAt: string | null; decidedAt: string | null; decisionNote: string | null; operationalAcceptanceDate: string | null };
type Legacy = { inServiceOn: string; statement: string; attestedAt: string | null };
type Data = { commissionedOn: string | null; targetCommissioningOn: string | null; commissioningBasis: 'commissioning_record' | 'legacy_attested' | 'legacy_unverified' | null; legacy: Legacy | null; standardReference: string; canPrepare: boolean; template: { key: string; label: string }[]; data: Rec[] };

const RESULT: Record<Item['result'], { text: string; fg: string; bg: string }> = {
  pass: { text: 'Pass', fg: '#14532D', bg: '#DCFCE7' }, fail: { text: 'Fail', fg: '#7F1D1D', bg: '#FEE2E2' },
  not_applicable: { text: 'N/A', fg: '#5F6270', bg: '#F1F0EC' }, not_tested: { text: 'Not tested', fg: '#7C2D12', bg: '#FFEDD5' },
};
const btn = { minHeight: 32, padding: '0 12px', border: '1px solid #D8D5CF', borderRadius: 8, background: '#fff', font: '600 12px Archivo,sans-serif', cursor: 'pointer' } as const;
const primary = { ...btn, background: '#174C4F', borderColor: '#174C4F', color: '#fff' } as const;
const BASIS = { commissioning_record: 'accepted commissioning record', legacy_attested: 'legacy attestation (commissioned before Tropos)', legacy_unverified: 'date recorded before commissioning records (not verified)' } as const;
const when = (s: string | null) => (s ? new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

export function CommissioningCard({ siteId, fetcher, canDecide, toast }: { siteId: string; fetcher: Fetcher; canDecide: boolean; toast: (m: string, t?: 'warn') => void }) {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const [draft, setDraft] = useState<Record<string, Item['result']>>({});
  const [decision, setDecision] = useState({ date: '', note: '' });
  const [legacy, setLegacy] = useState({ open: false, date: '', statement: '' });
  const load = () => fetcher(`/v1/energy/sites/${siteId}/commissioning`).then(async (r) => { if (r.ok) { const x = await r.json() as Data; setD(x); setDraft({}); } else setErr(`Commissioning records are unavailable (${r.status}).`); })
    .catch(() => setErr('Commissioning records are unavailable right now.'));
  useEffect(() => { setD(null); setErr(''); void load(); }, [siteId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <section style={card} aria-label="Commissioning"><p role="status" style={{ margin: 0, color: '#5F6270', fontSize: 13 }}>{err}</p></section>;
  if (!d) return null;
  const open = d.data.find((r) => r.status === 'draft' || r.status === 'submitted');
  const last = d.data.find((r) => r.status === 'accepted' || r.status === 'rejected');
  const post = async (path: string, body: unknown, ok: string) => {
    const r = await fetcher(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (r.ok) { const j = await r.json().catch(() => ({})) as { note?: string }; toast(j.note ?? ok); await load(); }
    else toast(((await r.json().catch(() => null)) as any)?.error?.message ?? `Not saved (${r.status}).`, 'warn');
  };
  const items: Item[] = open?.items ?? d.template.map((t) => ({ key: t.key, label: t.label, result: 'not_tested', note: null }));
  const editable = d.canPrepare && (!open || open.status === 'draft');
  return (
    <section style={card} aria-labelledby="com-h">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <h3 id="com-h" style={{ margin: 0, fontSize: 15 }}>Commissioning and acceptance</h3>
        <span style={{ fontSize: 12, color: '#5F6270' }}>{d.commissionedOn ? `Operating since ${when(d.commissionedOn)} · ${BASIS[d.commissioningBasis ?? 'legacy_unverified']}` : `Planned${d.targetCommissioningOn ? ` · target ${when(d.targetCommissioningOn)}` : ''} · not yet accepted`}</span>
      </div>
      <p style={{ margin: '6px 0 0', fontSize: 12, color: '#5F6270' }}>{d.standardReference}</p>
      {last ? <p style={{ margin: '8px 0 0', fontSize: 12 }}>Last decision: <strong>{last.status}</strong> on {when(last.decidedAt)}{last.operationalAcceptanceDate ? ` (operational acceptance ${when(last.operationalAcceptanceDate)})` : ''}{last.decisionNote ? ` · “${last.decisionNote}”` : ''}</p> : null}
      {open || d.canPrepare ? (
        <>
          <p style={{ margin: '10px 0 4px', fontSize: 13 }}>{open ? <>Record {open.status} · {open.summary.pass} pass · {open.summary.fail} fail · {open.summary.notApplicable} N/A · {open.summary.notTested} not tested</> : 'No open record. Results are entered by the commissioning engineer.'}</p>
          <div style={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label="Commissioning checklist">
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead><tr><th style={{ textAlign: 'left', padding: '6px 4px' }}>Check</th><th style={{ textAlign: 'left', padding: '6px 4px', width: 130 }}>Result</th></tr></thead>
              <tbody>{items.map((i) => (
                <tr key={i.key} style={{ borderTop: '1px solid #EFEDE8' }}>
                  <td style={{ padding: '6px 4px' }}>{i.label}{i.note ? <div style={{ color: '#5F6270', fontSize: 12 }}>{i.note}</div> : null}</td>
                  <td style={{ padding: '6px 4px' }}>{editable
                    ? <select aria-label={`Result: ${i.label}`} value={draft[i.key] ?? i.result} onChange={(e) => setDraft((x) => ({ ...x, [i.key]: e.target.value as Item['result'] }))}>
                        <option value="not_tested">Not tested</option><option value="pass">Pass</option><option value="fail">Fail</option><option value="not_applicable">Not applicable</option></select>
                    : <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 999, color: RESULT[i.result].fg, background: RESULT[i.result].bg }}>{RESULT[i.result].text}</span>}</td>
                </tr>))}</tbody>
            </table>
          </div>
          {editable ? (
            <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
              <button style={btn} disabled={!Object.keys(draft).length} onClick={() => void post(`/v1/energy/sites/${siteId}/commissioning`, { items: Object.entries(draft).map(([key, result]) => ({ key, result })) }, 'Checklist saved as a draft.')}>Save draft</button>
              {open ? <button style={primary} onClick={() => void post(`/v1/energy/commissioning/${open.id}/submit`, {}, 'Submitted for acceptance by the owner or energy manager.')}>Submit for acceptance</button> : null}
            </div>) : null}
          {open?.status === 'submitted' && canDecide ? (
            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <label style={{ fontSize: 12 }}>Operational acceptance date<br /><input type="date" value={decision.date} onChange={(e) => setDecision({ ...decision, date: e.target.value })} /></label>
              <label style={{ fontSize: 12, flex: '1 1 200px' }}>Note (required to reject)<br /><input style={{ width: '100%' }} value={decision.note} onChange={(e) => setDecision({ ...decision, note: e.target.value })} /></label>
              <button style={primary} disabled={!decision.date || open.summary.fail > 0} onClick={() => void post(`/v1/energy/commissioning/${open.id}/decision`, { decision: 'accepted', operationalAcceptanceDate: decision.date, ...(decision.note ? { note: decision.note } : {}) }, 'Accepted.')}>Accept</button>
              <button style={btn} disabled={decision.note.trim().length < 5} onClick={() => void post(`/v1/energy/commissioning/${open.id}/decision`, { decision: 'rejected', note: decision.note }, 'Rejected.')}>Reject</button>
              {open.summary.fail > 0 ? <span style={{ fontSize: 12, color: '#7F1D1D' }}>A record with a failed check cannot be accepted.</span> : null}
            </div>) : null}
        </>
      ) : <p style={{ margin: '10px 0 0', fontSize: 13, color: '#5F6270' }}>No commissioning record yet.</p>}
      {d.legacy ? <p style={{ margin: '10px 0 0', fontSize: 12 }}>Legacy attestation: in service since {when(d.legacy.inServiceOn)}, recorded {when(d.legacy.attestedAt)} · “{d.legacy.statement}”. No commissioning checklist exists in Tropos for this facility.</p> : null}
      {canDecide && !d.commissionedOn && !open && !d.data.some((r) => r.status === 'accepted') ? (legacy.open ? (
        <form style={{ marginTop: 12, display: 'grid', gap: 8 }} onSubmit={(e) => { e.preventDefault(); void post(`/v1/energy/sites/${siteId}/legacy-commissioning`, { inServiceOn: legacy.date, statement: legacy.statement }, 'Legacy in-service date recorded.'); }}>
          <p style={{ margin: 0, fontSize: 12, color: '#5F6270' }}>Only for a facility commissioned before it was registered in Tropos. Record what you hold (installer certificate, utility interconnection letter); Tropos does not create a commissioning checklist for it. The date cannot be changed afterwards.</p>
          <label style={{ fontSize: 12 }}>In-service date<br /><input type="date" required value={legacy.date} onChange={(e) => setLegacy({ ...legacy, date: e.target.value })} /></label>
          <label style={{ fontSize: 12 }}>Statement (at least 20 characters)<br /><textarea required minLength={20} rows={3} style={{ width: '100%' }} value={legacy.statement} onChange={(e) => setLegacy({ ...legacy, statement: e.target.value })} /></label>
          <span style={{ display: 'flex', gap: 8 }}><button type="submit" style={primary} disabled={!legacy.date || legacy.statement.trim().length < 20}>Record legacy date</button><button type="button" style={btn} onClick={() => setLegacy({ open: false, date: '', statement: '' })}>Cancel</button></span>
        </form>) : <button style={{ ...btn, marginTop: 12 }} onClick={() => setLegacy({ ...legacy, open: true })}>Commissioned before Tropos? Record a legacy date</button>) : null}
    </section>
  );
}
