// Phase C.6.1: Operations workflows over existing Core APIs. Same card, type and colour system as PlatformConsole.tsx;
// no new visual language. Every rule (who may act, which states are allowed, stale updates) is enforced by Core; these
// screens present the rules and the outcomes. A 409 means someone else changed the record: the screen reloads and
// says so instead of overwriting.
import { useState, type ReactNode } from 'react';
import { btn, card, dark, errText, h, input, lbl, Loading, mono, Pill, sub, t16, Table, useLoad, type ConsoleProps } from './PlatformConsole';

const isConflict = (e: unknown) => (e as any)?.status === 409 || (e as any)?.body?.error?.code === 'conflict';

function useRun(toast: ConsoleProps['toast'], after: () => void) {
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); toast(ok); }
    catch (e) { toast(isConflict(e) ? `Someone else changed this meanwhile — the latest version is shown. ${errText(e)}` : errText(e), 'warn'); }
    finally { setBusy(false); after(); }
  };
  return { busy, run };
}

// ── Support case: assignment, history and resolution ─────────────────────────────────────────────────────────────
export interface CasePanelProps extends Pick<ConsoleProps, 'client' | 'toast'> {
  caseId: string; caseRef: string; state: string; assigneeUserId: string | null; reload: () => void;
}
export function SupportCasePanel({ client, toast, caseId, caseRef, state, assigneeUserId, reload }: CasePanelProps) {
  const [staff, , staffErr] = useLoad<{ data: { userId: string; displayName: string }[] }>(client, `/v1/support/cases/${caseId}/assignees`);
  const [events, reloadEvents, evErr] = useLoad<{ data: { kind: string; body: string; byOperator: boolean; createdAt: string }[] }>(client, `/v1/support/cases/${caseId}/events`);
  const [who, setWho] = useState('');
  const [note, setNote] = useState('');
  const { busy, run } = useRun(toast, () => { reload(); reloadEvents(); });
  const resolved = state === 'resolved';
  const name = (id: string | null) => (id ? staff?.data.find((s) => s.userId === id)?.displayName ?? 'Someone outside the list' : 'Unassigned');
  return (
    <section style={{ ...card, marginTop: '14px' }} aria-labelledby="case-panel-h">
      <div id="case-panel-h" style={h}>{caseRef}: assignment and history</div>
      <div style={sub}>State: <Pill k={resolved ? 'resolved' : 'open'}>{state.replace('_', ' ').toUpperCase()}</Pill> · Assigned to: <strong>{name(assigneeUserId)}</strong></div>
      {resolved ? <p style={sub}>A resolved case keeps its last assignee. Reopen it with a reply if the driver gets back in touch.</p> : (
        <div style={{ marginTop: '12px', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label style={lbl}>Assign to
            <select style={input} value={who} onChange={(e) => setWho(e.target.value)} disabled={!staff}>
              <option value="">{staff ? 'Choose a person…' : staffErr ? 'Staff list unavailable' : 'Loading…'}</option>
              {staff?.data.map((s) => <option key={s.userId} value={s.userId}>{s.displayName}</option>)}
            </select>
          </label>
          <button type="button" style={dark} disabled={busy || !who || who === assigneeUserId}
            onClick={() => void run(() => client.request('POST', `/v1/support/cases/${caseId}/assign`, { userId: who, expectedAssigneeUserId: assigneeUserId }), `${caseRef} assigned to ${name(who)}.`)}>
            {assigneeUserId ? 'Reassign' : 'Assign'}
          </button>
          {assigneeUserId ? <button type="button" style={btn} disabled={busy}
            onClick={() => void run(() => client.request('POST', `/v1/support/cases/${caseId}/assign`, { userId: null, expectedAssigneeUserId: assigneeUserId }), `${caseRef} unassigned.`)}>Unassign</button> : null}
        </div>
      )}
      <div style={{ marginTop: '12px', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={{ ...lbl, flex: '1 1 260px' }}>{resolved ? 'Reopen with a note to the driver' : 'Resolution note to the driver'}
          <input style={input} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder={resolved ? 'What happens next' : 'What was done'} />
        </label>
        <button type="button" style={resolved ? btn : dark} disabled={busy || note.trim().length < 2}
          onClick={() => void run(() => client.request('POST', `/v1/support/cases/${caseId}/reply`, { body: note.trim(), state: resolved ? 'open' : 'resolved', expectedState: state }), resolved ? `${caseRef} reopened.` : `${caseRef} resolved.`).then(() => setNote(''))}>
          {resolved ? 'Reopen' : 'Resolve'}
        </button>
      </div>
      <div style={{ ...h, fontSize: '13px', marginTop: '16px' }}>History</div>
      {!events ? <Loading err={evErr} /> : (
        <Table label={`History of ${caseRef}`} cols={['When', 'Kind', 'Detail']} empty="No history yet."
          rows={events.data.map((e) => [<span style={mono}>{t16(e.createdAt)}</span>, e.kind === 'assigned' ? 'Assignment' : e.kind === 'reply' ? (e.byOperator ? 'Reply to driver' : 'From driver') : e.kind,
            e.kind === 'assigned' ? e.body.replace(/usr_[a-z0-9_]+/g, (id) => name(id)) : e.body])} />
      )}
    </section>
  );
}

// ── Failed background jobs (platform administrators) ───────────────────────────────────────────────────────────────
export function JobFailures({ client, toast }: ConsoleProps) {
  const [jobs, reload, err] = useLoad<{ data: { id: number; kind: string; attempts: number; maxAttempts: number; lastError: string | null; updatedAt: string }[] }>(client, '/v1/system/jobs?state=dead');
  const [confirm, setConfirm] = useState<number | null>(null);
  const { busy, run } = useRun(toast, () => { setConfirm(null); reload(); });
  return (
    <section style={card} aria-labelledby="jobs-h">
      <div id="jobs-h" style={h}>Failed background jobs</div>
      <div style={sub}>Jobs that reached their attempt limit. Fix the cause first, then retry: a retry runs the job once more from the start (attempts reset), and a job that already succeeded can never be retried. Payloads are not shown; error text is redacted.</div>
      {!jobs ? <Loading err={err} /> : (
        <Table label="Failed background jobs" cols={['Job', 'Kind', 'Attempts', 'Last error', 'Failed at', '']} empty="No failed jobs."
          rows={jobs.data.map((j) => [<span style={mono}>#{j.id}</span>, j.kind, `${j.attempts} of ${j.maxAttempts}`, j.lastError ?? '—', <span style={mono}>{t16(j.updatedAt)}</span>,
            confirm === j.id
              ? <span style={{ display: 'inline-flex', gap: '6px' }}><button type="button" style={dark} disabled={busy} onClick={() => void run(() => client.request('POST', `/v1/system/jobs/${j.id}/retry`, {}), `Job #${j.id} queued for one more run.`)}>Confirm retry</button>
                  <button type="button" style={btn} onClick={() => setConfirm(null)}>Cancel</button></span>
              : <button type="button" style={btn} onClick={() => setConfirm(j.id)} aria-label={`Retry job ${j.id}`}>Retry…</button>])} />
      )}
    </section>
  );
}

// ── Charger maintenance: alarm → work order → technician → completion ──────────────────────────────────────────────
type WO = { id: string; chargerId: string | null; chargerOcppId: string | null; title: string; kind: string; state: string; assigneeUserId: string | null; findings: string | null; completedAt: string | null; createdAt: string };
const NEXT: Record<string, { to: string; label: string } | null> = { open: { to: 'scheduled', label: 'Schedule' }, scheduled: { to: 'in_progress', label: 'Start work' }, in_progress: { to: 'done', label: 'Close with findings' }, done: null, cancelled: null };
export function ChargerMaintenance({ client, toast }: ConsoleProps) {
  const [alarms, reloadAlarms, aErr] = useLoad<{ data: { id: string; chargerId: string; chargerOcppId: string; severity: string; message: string; raisedAt: string; clearedAt: string | null; workOrderId: string | null }[] }>(client, '/v1/chargers/alarms');
  const [wos, reloadWos, wErr] = useLoad<{ data: WO[] }>(client, '/v1/work-orders');
  const [open, setOpen] = useState<string | null>(null);
  const reload = () => { reloadAlarms(); reloadWos(); };
  const { busy, run } = useRun(toast, reload);
  const chargerWos = (wos?.data ?? []).filter((w) => w.chargerId);
  return (
    <section style={card} aria-labelledby="maint-h">
      <div id="maint-h" style={h}>Charger maintenance</div>
      <div style={sub}>From a charger alarm to a work order, a technician and a closed job with findings. Closing a work order clears its alarm. Done and cancelled work orders never change; further work is a new work order.</div>
      <div style={{ ...h, fontSize: '13px', marginTop: '14px' }}>Alarms</div>
      {!alarms ? <Loading err={aErr} /> : (
        <Table label="Charger alarms" cols={['Raised', 'Charger', 'Severity', 'Alarm', 'Work order']} empty="No charger alarms in the last 14 days."
          rows={alarms.data.map((a) => [<span style={mono}>{t16(a.raisedAt)}</span>, a.chargerOcppId, <Pill k={a.severity === 'major' || a.severity === 'critical' ? 'high' : 'warning'}>{a.severity.toUpperCase()}</Pill>,
            <span>{a.message}{a.clearedAt ? <span style={mono}> · cleared</span> : null}</span>,
            a.workOrderId ? <span style={mono}>{a.workOrderId}</span> : a.clearedAt ? '—'
              : <button type="button" style={btn} disabled={busy} onClick={() => void run(() => client.request('POST', '/v1/work-orders', { chargerId: a.chargerId, alarmId: a.id, kind: 'corrective', title: a.message.slice(0, 200) }), 'Work order created from the alarm.')}>Create work order</button>])} />
      )}
      <div style={{ ...h, fontSize: '13px', marginTop: '16px' }}>Work orders</div>
      {!wos ? <Loading err={wErr} /> : (
        <Table label="Charger work orders" cols={['Created', 'Charger', 'Work', 'State', 'Next step']} empty="No charger work orders."
          rows={chargerWos.map((w) => [<span style={mono}>{t16(w.createdAt)}</span>, w.chargerOcppId ?? '—', <span>{w.title}{w.findings ? <div style={sub}>Findings: {w.findings}</div> : null}</span>,
            <Pill k={w.state === 'done' ? 'done' : w.state === 'cancelled' ? 'cancelled' : 'open'}>{w.state.replace('_', ' ').toUpperCase()}</Pill>,
            NEXT[w.state] ? <button type="button" style={btn} aria-expanded={open === w.id} onClick={() => setOpen(open === w.id ? null : w.id)}>{open === w.id ? 'Close' : 'Manage…'}</button> : '—'])} />
      )}
      {open ? <WorkOrderStep key={open} wo={chargerWos.find((w) => w.id === open)!} client={client} busy={busy} run={run} /> : null}
    </section>
  );
}

function WorkOrderStep({ wo, client, busy, run }: { wo: WO | undefined; client: ConsoleProps['client']; busy: boolean; run: (fn: () => Promise<unknown>, ok: string) => Promise<void> }): ReactNode {
  const [people] = useLoad<{ data: { userId: string; displayName?: string; name?: string }[] }>(client, wo ? `/v1/work-orders/${wo.id}/assignees` : null);
  const [who, setWho] = useState('');
  const [findings, setFindings] = useState('');
  if (!wo) return null;
  const next = NEXT[wo.state];
  return (
    <div style={{ marginTop: '12px', padding: '12px', border: '1px solid #EFEDE8', borderRadius: '10px', display: 'grid', gap: '10px' }} aria-label={`Manage ${wo.title}`} role="group">
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={lbl}>Technician
          <select style={input} value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">{people ? 'Choose…' : 'Loading…'}</option>
            {people?.data.map((p) => <option key={p.userId} value={p.userId}>{p.displayName ?? p.name ?? p.userId}</option>)}
          </select>
        </label>
        <button type="button" style={btn} disabled={busy || !who} onClick={() => void run(() => client.request('POST', `/v1/work-orders/${wo.id}/assign`, { assigneeUserId: who }), 'Technician assigned and notified.')}>Assign</button>
      </div>
      {next?.to === 'done' ? (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label style={{ ...lbl, flex: '1 1 260px' }}>Findings (required to close)
            <input style={input} value={findings} onChange={(e) => setFindings(e.target.value)} maxLength={4000} />
          </label>
          <button type="button" style={dark} disabled={busy || findings.trim().length < 3} onClick={() => void run(() => client.request('POST', `/v1/work-orders/${wo.id}/state`, { state: 'done', findings: findings.trim() }), 'Work order closed; its alarm is cleared.')}>Close with findings</button>
        </div>
      ) : next ? <div><button type="button" style={dark} disabled={busy} onClick={() => void run(() => client.request('POST', `/v1/work-orders/${wo.id}/state`, { state: next.to }), `Work order: ${next.label.toLowerCase()}.`)}>{next.label}</button></div> : null}
      <div><button type="button" style={btn} disabled={busy} onClick={() => { if (window.confirm('Cancel this work order? A cancelled work order cannot be reopened.')) void run(() => client.request('POST', `/v1/work-orders/${wo.id}/state`, { state: 'cancelled' }), 'Work order cancelled.'); }}>Cancel work order…</button></div>
    </div>
  );
}
