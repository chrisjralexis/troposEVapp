// C.9.4.4: commissioning checklist and operational acceptance for an Energy facility.
//
// The checklist follows the categories of IEC 62446-1 (grid-connected PV: documentation, commissioning tests and
// inspection). The edition and the pass criteria are the commissioning engineer's to confirm; Tropos records results,
// it does not judge electrical measurements. Rules:
//  • A preparer (energy.write or workorders.write on the site) keeps one open record per facility (draft → submitted).
//  • Submitting needs a result for every item (pass, fail or not applicable): "not tested" cannot be submitted.
//  • Acceptance needs no failed item, an operational-acceptance date, and a DIFFERENT person: the facility's owner
//    representative, its energy manager or the organisation administrator. Rejection records the reason.
//  • Acceptance sets the facility's commissioning date only if none is recorded; an existing date is never moved.
//  • Evidence documents must belong to the same facility. Every step is audited; records are never deleted.
import type { Hono } from 'hono';
import { z } from 'zod';
import type { Deps, Env } from './common';
import { audit, body, iso, newId, requireAuth } from './common';
import { siteAllowed, type Principal } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';

type Row = Record<string, unknown>;
export const STANDARD_REFERENCE = 'Structured on IEC 62446-1 (grid-connected PV systems: documentation, commissioning tests and inspection). Edition and pass criteria to be confirmed by the commissioning engineer.';
export const COMMISSIONING_ITEMS = [
  { key: 'documentation', label: 'System documentation, datasheets and single-line diagram' },
  { key: 'visual_inspection', label: 'Visual inspection of the mechanical and electrical installation' },
  { key: 'earthing_bonding', label: 'Continuity of protective earthing and equipotential bonding' },
  { key: 'polarity', label: 'Polarity of every DC string' },
  { key: 'string_voc', label: 'String open-circuit voltage within the expected range' },
  { key: 'string_current', label: 'String short-circuit or operating current within the expected range' },
  { key: 'insulation_resistance', label: 'DC insulation resistance' },
  { key: 'inverter_function', label: 'Inverter start-up, shutdown and grid-protection settings (as required by the utility)' },
  { key: 'battery_safety', label: 'Battery installation, protection and manufacturer commissioning (where a battery is installed)' },
  { key: 'labelling', label: 'Labels, warning signs and isolation points' },
  { key: 'monitoring', label: 'Monitoring connected and first data received in Tropos' },
  { key: 'handover', label: 'As-built documents and operating instructions handed to the owner' },
] as const;
const KEYS = COMMISSIONING_ITEMS.map((i) => i.key) as [string, ...string[]];
const Item = z.object({ key: z.enum(KEYS), result: z.enum(['pass', 'fail', 'not_applicable', 'not_tested']), note: z.string().max(1000).optional(), evidenceDocumentId: z.string().max(64).optional() }).strict();
const Save = z.object({ items: z.array(Item).min(1).max(COMMISSIONING_ITEMS.length) }).strict();
const Decision = z.object({ decision: z.enum(['accepted', 'rejected']), note: z.string().max(2000).optional(), operationalAcceptanceDate: z.iso.date().optional() }).strict();
const ACCEPTOR_ROLES = new Set(['energy_owner', 'energy_manager', 'org_admin']);

type ItemOut = { key: string; label: string; result: string; note: string | null; evidenceDocumentId: string | null };
const merged = (stored: unknown): ItemOut[] => {
  const s = (Array.isArray(stored) ? stored : []) as ItemOut[];
  return COMMISSIONING_ITEMS.map((t) => { const x = s.find((i) => i.key === t.key); return { key: t.key, label: t.label, result: x?.result ?? 'not_tested', note: x?.note ?? null, evidenceDocumentId: x?.evidenceDocumentId ?? null }; });
};
const dto = (r: Row) => {
  const items = merged(r.checklist);
  return {
    id: r.id as string, siteId: r.energy_site_id as string, status: r.status as string, items, standardReference: r.standard_reference as string,
    summary: { pass: items.filter((i) => i.result === 'pass').length, fail: items.filter((i) => i.result === 'fail').length, notApplicable: items.filter((i) => i.result === 'not_applicable').length, notTested: items.filter((i) => i.result === 'not_tested').length },
    preparedBy: r.prepared_by as string, preparedAt: iso(r.prepared_at), submittedAt: iso(r.submitted_at),
    decidedBy: (r.decided_by as string | null) ?? null, decidedAt: iso(r.decided_at), decisionNote: (r.decision_note as string | null) ?? null,
    operationalAcceptanceDate: r.operational_acceptance_date ? String(r.operational_acceptance_date instanceof Date ? (r.operational_acceptance_date as Date).toISOString() : r.operational_acceptance_date).slice(0, 10) : null,
  };
};

export function registerEnergyCommissioning(app: Hono<Env>, deps: Deps) {
  const ctx = (tenantId: string, p: Principal) => ({ tenantIds: [tenantId], userId: p.userId });
  const siteOf = async (id: string) => (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id, commissioned_on::text AS commissioned_on, target_commissioning_on::text AS target_commissioning_on, commissioning_basis FROM energy_sites WHERE id=$1', [id]))).rows[0];
  const canDecide = (p: Principal, s: Row) => p.memberships.some((m) => m.tenantId === s.tenant_id && ACCEPTOR_ROLES.has(m.role));
  const canPrepare = (p: Principal, s: Row) => siteAllowed(p, 'energy.write', s.tenant_id as string, s.id as string) || siteAllowed(p, 'workorders.write', s.tenant_id as string, s.id as string);

  app.get('/v1/energy/sites/:id/commissioning', async (c) => {
    const p = requireAuth(c);
    const s = await siteOf(c.req.param('id'));
    if (!s || !siteAllowed(p, 'energy.read', s.tenant_id as string, s.id as string)) throw notFound('energy site');
    const { rows, legacy } = await deps.db.tx(ctx(s.tenant_id as string, p), async (q) => ({
      rows: (await q.query<Row>('SELECT * FROM energy_commissioning_records WHERE energy_site_id=$1 ORDER BY prepared_at DESC', [s.id])).rows,
      legacy: (await q.query<Row>('SELECT in_service_on::text AS in_service_on, statement, evidence_document_id, attested_by, attested_at FROM energy_legacy_commissioning WHERE energy_site_id=$1', [s.id])).rows[0],
    }));
    return c.json({ siteId: s.id, commissionedOn: (s.commissioned_on as string | null) ?? null, targetCommissioningOn: (s.target_commissioning_on as string | null) ?? null,
      commissioningBasis: (s.commissioning_basis as string | null) ?? null,
      legacy: legacy ? { inServiceOn: legacy.in_service_on, statement: legacy.statement, evidenceDocumentId: legacy.evidence_document_id ?? null, attestedBy: legacy.attested_by, attestedAt: iso(legacy.attested_at) } : null,
      template: COMMISSIONING_ITEMS, standardReference: STANDARD_REFERENCE, canPrepare: canPrepare(p, s), canDecide: canDecide(p, s), data: rows.map(dto) });
  });

  // C.9.5 F1: a facility commissioned before Tropos is recorded by attestation, never by a fabricated checklist.
  // Only an acceptor role (owner representative, energy manager, organisation administrator) attests; the date is
  // past, set once, never moved, and refused while a commissioning record is open or after one was accepted.
  const Legacy = z.object({ inServiceOn: z.iso.date(), statement: z.string().trim().min(20).max(2000), evidenceDocumentId: z.string().max(80).optional() }).strict();
  app.post('/v1/energy/sites/:id/legacy-commissioning', async (c) => {
    const p = requireAuth(c);
    const s = await siteOf(c.req.param('id'));
    if (!s || !siteAllowed(p, 'energy.read', s.tenant_id as string, s.id as string)) throw notFound('energy site');
    if (!canDecide(p, s)) throw new ApiError('forbidden', 'the facility owner\'s representative, its energy manager or the organisation administrator attests a legacy commissioning date');
    const req = await body(c, Legacy);
    if (req.inServiceOn > deps.now().toISOString().slice(0, 10)) throw new ApiError('bad_request', 'the in-service date cannot be in the future');
    const out = await deps.db.tx(ctx(s.tenant_id as string, p), async (q) => {
      const cur = (await q.query<Row>('SELECT commissioned_on FROM energy_sites WHERE id=$1 FOR UPDATE', [s.id])).rows[0]!;
      if (cur.commissioned_on) throw new ApiError('conflict', 'this facility already has a commissioning date; it is never moved');
      if ((await q.query<Row>(`SELECT 1 FROM energy_commissioning_records WHERE energy_site_id=$1 AND status IN ('draft','submitted','accepted')`, [s.id])).rows[0]) {
        throw new ApiError('conflict', 'this facility has a commissioning record in progress or accepted; use that workflow');
      }
      if (req.evidenceDocumentId && !(await q.query<Row>(`SELECT 1 FROM documents WHERE id=$1 AND owner_type='energy_site' AND owner_id=$2 AND deleted_at IS NULL`, [req.evidenceDocumentId, s.id])).rows[0]) {
        throw new ApiError('unprocessable', 'evidence must be a document of this facility');
      }
      const id = newId('elc');
      const at = deps.now().toISOString();
      await q.query(`INSERT INTO energy_legacy_commissioning (id, tenant_id, energy_site_id, in_service_on, statement, evidence_document_id, attested_by, attested_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [id, s.tenant_id, s.id, req.inServiceOn, req.statement, req.evidenceDocumentId ?? null, p.userId, at]);
      await q.query(`UPDATE energy_sites SET commissioned_on=$2, commissioning_basis='legacy_attested' WHERE id=$1`, [s.id, req.inServiceOn]);
      await audit(q, c, { tenantId: s.tenant_id as string, action: 'energy.commissioning.legacy_attested', category: 'energy', targetType: 'energy_site', targetId: s.id as string,
        detail: { attestationId: id, inServiceOn: req.inServiceOn, evidenceDocumentId: req.evidenceDocumentId ?? null } });
      return { id, at };
    });
    return c.json({ id: out.id, siteId: s.id, inServiceOn: req.inServiceOn, basis: 'legacy_attested', attestedAt: out.at,
      note: 'Recorded as a legacy in-service date. No commissioning checklist was created; the facility page shows the attestation, not a commissioning record.' }, 201);
  });

  app.post('/v1/energy/sites/:id/commissioning', async (c) => {
    const p = requireAuth(c);
    const s = await siteOf(c.req.param('id'));
    if (!s || !siteAllowed(p, 'energy.read', s.tenant_id as string, s.id as string)) throw notFound('energy site');
    if (!canPrepare(p, s)) throw new ApiError('forbidden', 'energy.write or workorders.write on this facility is required to prepare a commissioning record');
    const req = await body(c, Save);
    if (new Set(req.items.map((i) => i.key)).size !== req.items.length) throw new ApiError('bad_request', 'each checklist item may appear once');
    const out = await deps.db.tx(ctx(s.tenant_id as string, p), async (q) => {
      const docs = req.items.map((i) => i.evidenceDocumentId).filter(Boolean) as string[];
      if (docs.length) {
        const ok = (await q.query<Row>(`SELECT id FROM documents WHERE id = ANY($1) AND owner_type='energy_site' AND owner_id=$2 AND deleted_at IS NULL`, [docs, s.id])).rows.map((r) => r.id);
        const bad = docs.filter((d) => !ok.includes(d));
        if (bad.length) throw new ApiError('unprocessable', `evidence must be a document of this facility: ${bad.join(', ')}`);
      }
      const open = (await q.query<Row>(`SELECT * FROM energy_commissioning_records WHERE energy_site_id=$1 AND status IN ('draft','submitted') FOR UPDATE`, [s.id])).rows[0];
      if (open && open.status === 'submitted') throw new ApiError('conflict', 'a submitted record is awaiting acceptance; it cannot be edited (reject it to revise)');
      if (open && open.prepared_by !== p.userId) throw new ApiError('conflict', 'another person is preparing the open record for this facility');
      const items = merged([...(open ? merged(open.checklist) : []).filter((x) => !req.items.some((i) => i.key === x.key)), ...req.items]);
      if (open) {
        await q.query('UPDATE energy_commissioning_records SET checklist=$2 WHERE id=$1', [open.id, JSON.stringify(items)]);
        await audit(q, c, { tenantId: s.tenant_id as string, action: 'energy.commissioning.updated', category: 'energy', targetType: 'energy_site', targetId: s.id as string, detail: { recordId: open.id } });
        return (await q.query<Row>('SELECT * FROM energy_commissioning_records WHERE id=$1', [open.id])).rows[0]!;
      }
      const id = newId('ecr');
      await q.query(`INSERT INTO energy_commissioning_records (id, tenant_id, energy_site_id, status, checklist, standard_reference, prepared_by, prepared_at) VALUES ($1,$2,$3,'draft',$4,$5,$6,$7)`,
        [id, s.tenant_id, s.id, JSON.stringify(items), STANDARD_REFERENCE, p.userId, deps.now().toISOString()]);
      await audit(q, c, { tenantId: s.tenant_id as string, action: 'energy.commissioning.created', category: 'energy', targetType: 'energy_site', targetId: s.id as string, detail: { recordId: id } });
      return (await q.query<Row>('SELECT * FROM energy_commissioning_records WHERE id=$1', [id])).rows[0]!;
    });
    return c.json(dto(out), 201);
  });

  const recordFor = async (p: Principal, id: string) => {
    const r = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM energy_commissioning_records WHERE id=$1', [id]))).rows[0];
    if (!r || !siteAllowed(p, 'energy.read', r.tenant_id as string, r.energy_site_id as string)) throw notFound('commissioning record');
    return r;
  };

  // C.9.5 F1: validation runs on the row locked FOR UPDATE inside the transaction that changes its status, so a
  // concurrent draft save or decision cannot slip between the check and the transition.
  const lockOpen = async (q: { query: <T>(sql: string, args?: unknown[]) => Promise<{ rows: T[] }> }, id: string) =>
    (await q.query<Row>('SELECT * FROM energy_commissioning_records WHERE id=$1 FOR UPDATE', [id])).rows[0]!;

  app.post('/v1/energy/commissioning/:id/submit', async (c) => {
    const p = requireAuth(c);
    const r0 = await recordFor(p, c.req.param('id'));
    if (r0.prepared_by !== p.userId) throw new ApiError('forbidden', 'only the person preparing the record can submit it');
    await deps.db.tx(ctx(r0.tenant_id as string, p), async (q) => {
      const r = await lockOpen(q, r0.id as string);
      if (r.status !== 'draft') throw new ApiError('conflict', `this record is ${r.status}; only a draft can be submitted`);
      const untested = merged(r.checklist).filter((i) => i.result === 'not_tested').map((i) => i.key);
      if (untested.length) throw new ApiError('unprocessable', `every item needs a result before submission (pass, fail or not applicable): ${untested.join(', ')}`);
      await q.query(`UPDATE energy_commissioning_records SET status='submitted', submitted_at=$2 WHERE id=$1`, [r.id, deps.now().toISOString()]);
      await audit(q, c, { tenantId: r.tenant_id as string, action: 'energy.commissioning.submitted', category: 'energy', targetType: 'energy_site', targetId: r.energy_site_id as string, detail: { recordId: r.id } });
    });
    return c.json(dto({ ...(await recordFor(p, r0.id as string)) }));
  });

  app.post('/v1/energy/commissioning/:id/decision', async (c) => {
    const p = requireAuth(c);
    const r = await recordFor(p, c.req.param('id'));
    const d = await body(c, Decision);
    const role = p.memberships.find((m) => m.tenantId === r.tenant_id && ACCEPTOR_ROLES.has(m.role));
    if (!role) throw new ApiError('forbidden', 'the facility owner\'s representative, its energy manager or the organisation administrator decides');
    if (r.prepared_by === p.userId) throw new ApiError('forbidden', 'the person who prepared the record cannot accept or reject it');
    if (d.decision === 'accepted') {
      if (!d.operationalAcceptanceDate) throw new ApiError('bad_request', 'operationalAcceptanceDate is required to accept');
      if (d.operationalAcceptanceDate > deps.now().toISOString().slice(0, 10)) throw new ApiError('bad_request', 'the operational-acceptance date cannot be in the future');
    } else if (!d.note || d.note.trim().length < 5) throw new ApiError('bad_request', 'a rejection needs the reason (note)');
    const out = await deps.db.tx(ctx(r.tenant_id as string, p), async (q) => {
      const locked = await lockOpen(q, r.id as string);
      if (locked.status !== 'submitted') throw new ApiError('conflict', `this record is ${locked.status}; only a submitted record can be decided`);
      if (d.decision === 'accepted' && merged(locked.checklist).some((i) => i.result === 'fail' || i.result === 'not_tested')) {
        throw new ApiError('unprocessable', 'a record with a failed or untested item cannot be accepted; reject it with the corrective action needed');
      }
      await q.query(`UPDATE energy_commissioning_records SET status=$2, decided_by=$3, decided_at=$4, decision_note=$5, operational_acceptance_date=$6 WHERE id=$1`,
        [r.id, d.decision, p.userId, deps.now().toISOString(), d.note ?? null, d.decision === 'accepted' ? d.operationalAcceptanceDate : null]);
      let setDate = false;
      if (d.decision === 'accepted') {
        // Never moves an existing commissioning date; the basis lets the database verify the acceptance (0059).
        setDate = (await q.query(`UPDATE energy_sites SET commissioned_on=$2, commissioning_basis='commissioning_record' WHERE id=$1 AND commissioned_on IS NULL RETURNING id`, [r.energy_site_id, d.operationalAcceptanceDate])).rows.length > 0;
      }
      await audit(q, c, { tenantId: r.tenant_id as string, action: `energy.commissioning.${d.decision}`, category: 'energy', targetType: 'energy_site', targetId: r.energy_site_id as string,
        detail: { recordId: r.id, role: role.role, operationalAcceptanceDate: d.operationalAcceptanceDate ?? null, commissioningDateSet: setDate } });
      return setDate;
    });
    return c.json({ ...dto(await recordFor(p, r.id as string)), commissioningDateSet: out,
      note: d.decision === 'accepted' ? (out ? 'Accepted. The facility is now operating from the operational-acceptance date.' : 'Accepted. The facility already had a commissioning date; it was not changed.') : 'Rejected. The preparer can open a new record with the corrective actions.' });
  });
}
