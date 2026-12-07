// Support, disputes and driver refund requests.
// A dispute is a support case linked to a session/payment. Operators decide
// (refund | decline) with a reason; refunds go through the payment outbox.
import { effectivePaymentStatusSql } from '../services/payments';
import { notify } from './driver';
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import { SupportCaseRequest, formatMoney, money, permissionsFor, type CurrencyCode, type Role } from '@tropos/shared';
import type { Deps, Env } from './common';
import { actorOf, audit, body, iso, newId, num, requireAuth } from './common';
import { ctxFor, hasPerm } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';
import { decideRefund, processOutbox } from '../services/payments';

type Row = Record<string, unknown>;

export function registerSupport(app: Hono<Env>, deps: Deps) {
  async function createCase(c: Context<Env, any>, fields: { tenantId: string; reporter: string; category: string; siteId?: string | null; sessionId?: string | null; paymentId?: string | null; description: string; requestedAmountMinor?: number | null; channel?: string }) {
    const id = newId('sup');
    await deps.db.sys(async (q) => {
      await q.query(`INSERT INTO support_cases (id,tenant_id,reporter_user_id,category,site_id,session_id,payment_id,description,requested_amount_minor,channel) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [id, fields.tenantId, fields.reporter, fields.category, fields.siteId ?? null, fields.sessionId ?? null, fields.paymentId ?? null, fields.description, fields.requestedAmountMinor ?? null, fields.channel ?? 'in_app']);
      await q.query(`INSERT INTO case_events (case_id,tenant_id,actor_user_id,kind,body) VALUES ($1,$2,$3,'created',$4)`, [id, fields.tenantId, fields.reporter, fields.description]);
      await audit(q, c, { tenantId: fields.tenantId, action: fields.requestedAmountMinor ? 'support.refund_request.created' : 'support.case.created', category: 'support', targetType: 'support_case', targetId: id });
    });
    return id;
  }

  // Driver (or anyone signed in) reports an issue; routed to the site's operator.
  app.post('/v1/support/cases', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, SupportCaseRequest);
    let tenantId = 'ten_reap';
    if (req.siteId) {
      const s = (await deps.db.tx(ctxFor(p), (q) => q.query<Row>('SELECT tenant_id FROM sites WHERE id=$1', [req.siteId]))).rows[0];
      if (!s) throw notFound('site');
      tenantId = s.tenant_id as string;
    }
    if (req.sessionId) {
      const s = (await deps.db.tx(ctxFor(p), (q) => q.query<Row>('SELECT tenant_id, user_id FROM charging_sessions WHERE id=$1', [req.sessionId]))).rows[0];
      if (!s || s.user_id !== p.userId) throw notFound('session');
      tenantId = s.tenant_id as string;
    }
    const id = await createCase(c, { tenantId, reporter: p.userId, category: req.category, siteId: req.siteId, sessionId: req.sessionId, description: req.description });
    return c.json({ id, state: 'open', routedTo: tenantId }, 201);
  });

  // Driver requests a refund for their own completed session.
  const RefundReq = z.object({ amountMinor: z.number().int().positive().max(10_000_000), reason: z.string().min(5).max(1000) });
  app.post('/v1/sessions/:id/refund-request', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, RefundReq);
    // Ownership is checked on the session (RLS: own sessions); the payment belongs to the operator, so it is read privileged.
    const s0 = (await deps.db.tx(ctxFor(p), (q) => q.query<Row>('SELECT * FROM charging_sessions WHERE id=$1', [c.req.param('id')]))).rows[0];
    const pay = s0 && s0.user_id === p.userId ? (await deps.db.sys((q) => q.query<Row>('SELECT id, amount_minor FROM payments WHERE session_id=$1 ORDER BY created_at DESC LIMIT 1', [s0.id]))).rows[0] : undefined;
    const s: Row | undefined = s0 ? { ...s0, payment_id: pay?.id ?? null, paid: pay?.amount_minor ?? null } : undefined;
    if (!s || s.user_id !== p.userId) throw notFound('session');
    if (s.state !== 'completed' || !s.payment_id) throw new ApiError('conflict', 'only completed, paid sessions can be disputed');
    if (req.amountMinor > num(s.paid)) throw new ApiError('unprocessable', 'requested amount exceeds what was paid', { paidMinor: num(s.paid) });
    const open = (await deps.db.sys((q) => q.query<Row>(`SELECT id FROM support_cases WHERE session_id=$1 AND state NOT IN ('resolved','closed')`, [s.id]))).rows[0];
    if (open) throw new ApiError('conflict', 'a request for this session is already open', { caseId: open.id });
    const id = await createCase(c, { tenantId: s.tenant_id as string, reporter: p.userId, category: 'billing', siteId: s.site_id as string, sessionId: s.id as string, paymentId: s.payment_id as string, description: req.reason, requestedAmountMinor: req.amountMinor });
    return c.json({ id, state: 'open', routedTo: s.tenant_id }, 201);
  });

  app.get('/v1/support/cases/mine', async (c) => {
    const p = requireAuth(c);
    const rows = (await deps.db.sys((q) => q.query<Row>(`SELECT id, category, session_id, state, decision, decision_reason, requested_amount_minor, created_at, updated_at FROM support_cases WHERE reporter_user_id=$1 ORDER BY created_at DESC LIMIT 50`, [p.userId]))).rows;
    return c.json({ data: rows.map((r) => ({ id: r.id, category: r.category, sessionId: r.session_id, state: r.state, decision: r.decision, decisionReason: r.decision_reason,
      requestedAmountMinor: r.requested_amount_minor == null ? null : num(r.requested_amount_minor), createdAt: iso(r.created_at), updatedAt: iso(r.updated_at) })) });
  });

  // Operator inbox (support.manage). Reporter identity is a display name only.
  app.get('/v1/support/cases', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'support.manage')) throw new ApiError('forbidden', 'support.manage required');
    const kind = c.req.query('kind'); // 'disputes' → billing cases with money attached
    const rows = (await deps.db.tx(ctxFor(p, 'support.manage'), (q) => q.query<Row>(
      `SELECT sc.*, st.name AS site_name, cs.meter_start_wh, cs.meter_stop_wh, cs.gross_minor, cs.state AS session_state, cs.failure_reason,
         pay.amount_minor AS paid_minor, ${effectivePaymentStatusSql('pay')} AS payment_status, pay.receipt_number,
         (SELECT coalesce(sum(amount_minor),0) FROM refunds r WHERE r.payment_id=pay.id AND r.state IN ('approved','processed')) AS refunded_minor
       FROM support_cases sc LEFT JOIN sites st ON st.id=sc.site_id LEFT JOIN charging_sessions cs ON cs.id=sc.session_id
       LEFT JOIN payments pay ON pay.id = coalesce(sc.payment_id, (SELECT id FROM payments WHERE session_id=sc.session_id ORDER BY created_at DESC LIMIT 1))
       WHERE ($1::text IS NULL OR (sc.category='billing' AND pay.id IS NOT NULL)) ORDER BY sc.created_at DESC LIMIT 200`, [kind === 'disputes' ? 'x' : null]))).rows;
    const reporters = await deps.db.sys((q) => q.query<Row>('SELECT id, display_name FROM users WHERE id = ANY($1)', [[...new Set(rows.map((r) => r.reporter_user_id).filter(Boolean))]]));
    const name = new Map(reporters.rows.map((u) => [u.id, u.display_name]));
    const now = deps.now().getTime();
    return c.json({ data: rows.map((r) => ({
      id: r.id, tenantId: r.tenant_id, category: r.category, channel: r.channel, state: r.state, siteId: r.site_id, siteName: r.site_name ?? null,
      sessionId: r.session_id, reporter: name.get(r.reporter_user_id) ?? 'Unknown', description: r.description,
      requestedAmountMinor: r.requested_amount_minor == null ? null : num(r.requested_amount_minor),
      paidMinor: r.paid_minor == null ? null : num(r.paid_minor), refundedMinor: num(r.refunded_minor), paymentStatus: r.payment_status ?? null, receiptNumber: r.receipt_number ?? null,
      evidence: r.session_id ? { energyKwh: r.meter_stop_wh != null ? (num(r.meter_stop_wh) - num(r.meter_start_wh)) / 1000 : null, sessionState: r.session_state, failureReason: r.failure_reason ?? null, source: 'measured' } : null,
      assigneeUserId: r.assignee_user_id ?? null, decision: r.decision, decisionReason: r.decision_reason, ageHours: Math.round((now - Date.parse(iso(r.created_at)!)) / 360_000) / 10,
      createdAt: iso(r.created_at), updatedAt: iso(r.updated_at) })) });
  });

  app.get('/v1/support/cases/:id/events', async (c) => {
    const p = requireAuth(c);
    const sc = (await deps.db.sys((q) => q.query<Row>('SELECT tenant_id, reporter_user_id FROM support_cases WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!sc || !(sc.reporter_user_id === p.userId || hasPerm(p, 'support.manage', sc.tenant_id as string))) throw notFound('case');
    // Assignment events name internal staff accounts: shown to the organisation's support staff, not to the reporter.
    const staff = hasPerm(p, 'support.manage', sc.tenant_id as string);
    const rows = (await deps.db.sys((q) => q.query<Row>(`SELECT kind, body, actor_user_id, created_at FROM case_events WHERE case_id=$1 AND ($2 OR kind <> 'assigned') ORDER BY id`, [c.req.param('id'), staff]))).rows;
    return c.json({ data: rows.map((r) => ({ kind: r.kind, body: r.body, byOperator: r.actor_user_id !== sc.reporter_user_id, createdAt: iso(r.created_at) })) });
  });

  const Reply = z.object({ body: z.string().min(2).max(2000), state: z.enum(['open', 'in_progress', 'waiting', 'resolved']).optional() });
  app.post('/v1/support/cases/:id/reply', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Reply);
    const sc = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM support_cases WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!sc || !hasPerm(p, 'support.manage', sc.tenant_id as string)) throw notFound('case');
    const next = req.state ?? (sc.state === 'open' ? 'waiting' : sc.state);
    await deps.db.tx({ tenantIds: [sc.tenant_id as string], userId: p.userId }, async (q) => {
      await q.query(`INSERT INTO case_events (case_id,tenant_id,actor_user_id,kind,body) VALUES ($1,$2,$3,'reply',$4)`, [sc.id, sc.tenant_id, p.userId, req.body]);
      await q.query(`UPDATE support_cases SET state=$2, assignee_user_id=coalesce(assignee_user_id,$3), updated_at=now() WHERE id=$1`, [sc.id, next, p.userId]);
      await audit(q, c, { tenantId: sc.tenant_id as string, action: 'support.case.replied', category: 'support', targetType: 'support_case', targetId: sc.id as string, detail: { state: next } });
    });
    return c.json({ id: sc.id, state: next });
  });

  // C.5.4 (C2-QA-01): explicit assignment and reassignment. The assigner needs support.manage in the case's
  // organisation; the assignee must be able to handle support there too (never someone from another organisation or a
  // driver). A resolved case keeps its last assignee. Every change is a case event and an audit record.
  const Assign = z.object({ userId: z.string().max(80).nullable(), note: z.string().max(500).optional() });
  app.post('/v1/support/cases/:id/assign', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Assign);
    const sc = (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id, state, assignee_user_id FROM support_cases WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!sc || !hasPerm(p, 'support.manage', sc.tenant_id as string)) throw notFound('case');
    if (sc.state === 'resolved') throw new ApiError('conflict', 'a resolved case is not reassigned');
    if (req.userId) {
      const roles = (await deps.db.sys((q) => q.query<Row>('SELECT m.role FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.user_id=$1 AND m.tenant_id=$2 AND u.disabled_at IS NULL', [req.userId, sc.tenant_id]))).rows.map((r) => r.role as Role);
      if (!permissionsFor(roles).has('support.manage')) throw new ApiError('unprocessable', 'the assignee must handle support in this organisation');
    }
    if ((sc.assignee_user_id ?? null) === req.userId) return c.json({ id: sc.id, assigneeUserId: req.userId, changed: false });
    await deps.db.tx({ tenantIds: [sc.tenant_id as string], userId: p.userId }, async (q) => {
      await q.query('UPDATE support_cases SET assignee_user_id=$2, updated_at=now() WHERE id=$1', [sc.id, req.userId]);
      await q.query(`INSERT INTO case_events (case_id,tenant_id,actor_user_id,kind,body) VALUES ($1,$2,$3,'assigned',$4)`, [sc.id, sc.tenant_id, p.userId,
        `${req.userId ? `assigned to ${req.userId}` : 'unassigned'}${sc.assignee_user_id ? ` (was ${sc.assignee_user_id})` : ''}${req.note ? `: ${req.note}` : ''}`]);
      await audit(q, c, { tenantId: sc.tenant_id as string, action: !req.userId ? 'support.case.unassigned' : sc.assignee_user_id ? 'support.case.reassigned' : 'support.case.assigned', category: 'support', targetType: 'support_case', targetId: sc.id as string,
        detail: { from: sc.assignee_user_id ?? null, to: req.userId } });
    });
    return c.json({ id: sc.id, assigneeUserId: req.userId, changed: true });
  });

  const Decision = z.object({ decision: z.enum(['refund', 'decline']), amountMinor: z.number().int().positive().optional(), reason: z.string().min(5).max(500) });
  app.post('/v1/support/cases/:id/decision', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Decision);
    const sc = (await deps.db.sys((q) => q.query<Row>(`SELECT sc.*, coalesce(sc.payment_id, (SELECT id FROM payments WHERE session_id=sc.session_id ORDER BY created_at DESC LIMIT 1)) AS pay_id FROM support_cases sc WHERE sc.id=$1`, [c.req.param('id')]))).rows[0];
    if (!sc || !hasPerm(p, 'payments.refund', sc.tenant_id as string)) throw notFound('case');
    if (sc.decision) throw new ApiError('conflict', `already decided: ${sc.decision}`);
    if (req.decision === 'refund' && !sc.pay_id) throw new ApiError('unprocessable', 'case has no payment to refund');
    if (req.decision === 'refund' && !req.amountMinor && !sc.requested_amount_minor) throw new ApiError('bad_request', 'amountMinor required');
    let refund: { refundId: string } | null = null;
    let currency = 'XCD';
    await deps.db.sys(async (q) => {
      // Claim the decision first (Phase 5.5): two concurrent decisions — a double click, two operators, two API
      // instances — both passed the check above and could each issue a refund. Only the claim winner proceeds.
      const won = (await q.query(`UPDATE support_cases SET decision=$2, decision_reason=$3, state='resolved', payment_id=coalesce(payment_id,$4), updated_at=now() WHERE id=$1 AND decision IS NULL RETURNING id`,
        [sc.id, req.decision, req.reason, sc.pay_id])).rows[0];
      if (!won) throw new ApiError('conflict', 'already decided');
      if (sc.pay_id) currency = String((await q.query<Row>('SELECT currency FROM payments WHERE id=$1', [sc.pay_id])).rows[0]?.currency ?? currency);
      if (req.decision === 'refund') refund = await decideRefund(q, actorOf(c), { paymentId: sc.pay_id as string, amountMinor: req.amountMinor ?? num(sc.requested_amount_minor), reason: req.reason });
      await q.query(`INSERT INTO case_events (case_id,tenant_id,actor_user_id,kind,body) VALUES ($1,$2,$3,'decision',$4)`, [sc.id, sc.tenant_id, p.userId, `${req.decision}: ${req.reason}`]);
      await audit(q, c, { tenantId: sc.tenant_id as string, action: `dispute.${req.decision}`, category: req.decision === 'refund' ? 'money' : 'support', targetType: 'support_case', targetId: sc.id as string });
    });
      await notify(deps, { userId: sc.reporter_user_id as string, tenantId: sc.tenant_id as string, kind: 'support', title: req.decision === 'refund' ? 'Refund approved' : 'Your request was declined',
      body: req.decision === 'refund' ? `${formatMoney(money(req.amountMinor ?? num(sc.requested_amount_minor), currency as CurrencyCode))} is being refunded. ${req.reason}` : req.reason, refType: 'support_case', refId: sc.id as string });
    await processOutbox(deps);
    return c.json({ id: sc.id, decision: req.decision, state: 'resolved', refundId: refund ? (refund as { refundId: string }).refundId : null });
  });
}
