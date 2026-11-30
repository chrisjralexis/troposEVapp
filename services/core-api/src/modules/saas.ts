// SaaS commercial structure: plans, bundles, subscriptions, trials, licensed quantities, measured usage.
// Deliberately no prices and no billing: amounts live in REAP's commercial agreements (price_ref points to them),
// and Tropos produces usage evidence for REAP's invoicing. Suspension uses the two-person approval (tenant_suspend).
import type { Hono } from 'hono';
import { z } from 'zod';
import { PLANS, planById, type Feature } from '@tropos/shared';
import type { Deps, Env } from './common';
import { audit, body, iso, newId, num, requireAuth } from './common';
import type { Queryable } from '../db/db';
import type { Principal } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';

type Row = Record<string, unknown>;
export const UNITS = ['site', 'charger', 'vehicle', 'asset', 'user'] as const;
export type Unit = (typeof UNITS)[number];

const COUNT: Record<Unit, string> = {
  site: `SELECT (SELECT count(*) FROM sites WHERE tenant_id=$1) + (SELECT count(*) FROM energy_sites WHERE tenant_id=$1) AS n`,
  charger: `SELECT count(*) AS n FROM chargers WHERE tenant_id=$1 AND lifecycle <> 'retired'`,
  vehicle: `SELECT count(*) AS n FROM vehicles WHERE tenant_id=$1`,
  asset: `SELECT count(*) AS n FROM energy_devices WHERE tenant_id=$1 AND decommissioned_on IS NULL`,
  user: `SELECT count(DISTINCT user_id) AS n FROM memberships WHERE tenant_id=$1`,
};
export const countUnit = async (q: Queryable, tenantId: string, unit: Unit) => num((await q.query<Row>(COUNT[unit], [tenantId])).rows[0]!.n);

export async function currentSubscription(q: Queryable, tenantId: string) {
  const s = (await q.query<Row>(`SELECT * FROM subscriptions WHERE tenant_id=$1 AND status <> 'cancelled'`, [tenantId])).rows[0];
  if (!s) return null;
  const limits = (await q.query<Row>('SELECT unit, quantity FROM subscription_limits WHERE subscription_id=$1', [s.id])).rows;
  return { s, limits: Object.fromEntries(limits.map((l) => [l.unit as string, l.quantity == null ? null : num(l.quantity)])) as Partial<Record<Unit, number | null>> };
}

/** Enforce a licensed quantity before creating one more unit. No subscription or no limit = not enforced. */
export async function assertWithinLimit(q: Queryable, tenantId: string, unit: Unit) {
  const sub = await currentSubscription(q, tenantId);
  const limit = sub?.limits[unit];
  if (limit == null) return;
  const used = await countUnit(q, tenantId, unit);
  if (used >= limit) throw new ApiError('conflict', `licensed ${unit} limit reached (${used} of ${limit}); contact REAP to extend the subscription`, { reason: 'limit_reached', unit, used, limit });
}

/** Daily job: measure usage per tenant; alert on over-limit and ended trials (no automatic suspension). */
export async function measureUsage(deps: Deps): Promise<number> {
  const day = deps.now().toISOString().slice(0, 10);
  const at = deps.now().toISOString();
  const tenants = (await deps.db.sys((q) => q.query<Row>(`SELECT id FROM tenants WHERE kind <> 'platform'`))).rows;
  for (const t of tenants) {
    await deps.db.sys(async (q) => {
      const tid = t.id as string;
      const put = (unit: string, qty: number) => q.query(`INSERT INTO usage_snapshots (tenant_id,day,unit,quantity,measured_at) VALUES ($1,$2,$3,$4,$5)
        ON CONFLICT (tenant_id,day,unit) DO UPDATE SET quantity=excluded.quantity, measured_at=excluded.measured_at`, [tid, day, unit, qty, at]);
      for (const u of UNITS) await put(u, await countUnit(q, tid, u));
      const ses = (await q.query<Row>(`SELECT count(*) n, coalesce(sum(meter_stop_wh - meter_start_wh),0) wh FROM charging_sessions WHERE tenant_id=$1 AND state='completed' AND ended_at >= $2::date AND ended_at < $2::date + 1`, [tid, day])).rows[0]!;
      await put('session', num(ses.n));
      await put('energy_kwh', Math.round(num(ses.wh)) / 1000);
      const sub = await currentSubscription(q, tid);
      if (!sub) return;
      for (const u of UNITS) {
        const lim = sub.limits[u];
        if (lim != null) { const used = await countUnit(q, tid, u); if (used > lim) deps.alerts.alert(`saas.over_limit.${tid}.${u}`, `${tid} uses ${used} ${u}s against a licence of ${lim}`); }
      }
      if (sub.s.status === 'trial' && String(iso(sub.s.trial_ends_on)).slice(0, 10) < day) deps.alerts.alert(`saas.trial_ended.${tid}`, `Trial for ${tid} ended on ${String(iso(sub.s.trial_ends_on)).slice(0, 10)}; REAP to convert or cancel`);
    });
  }
  return tenants.length;
}

const isPlatform = (p: Principal) => p.memberships.some((m) => m.role === 'platform_admin');
const features = (planIds: string[]) => [...new Set(planIds.flatMap((id) => planById(id)?.features ?? []))] as Feature[];

function view(sub: { s: Row; limits: Partial<Record<Unit, number | null>> } | null, planId: string, usage: Record<string, number>, today: string) {
  const plans = [sub ? (sub.s.plan_id as string) : planId, ...((sub?.s.bundle as string[]) ?? [])];
  return {
    plan: planById(plans[0]!) ?? null, bundle: plans.slice(1).map((id) => planById(id)).filter(Boolean), features: features(plans),
    subscription: sub ? {
      id: sub.s.id, status: sub.s.status, billingPeriod: sub.s.billing_period, startedOn: String(iso(sub.s.started_on)).slice(0, 10),
      trialEndsOn: sub.s.trial_ends_on ? String(iso(sub.s.trial_ends_on)).slice(0, 10) : null,
      trialDaysLeft: sub.s.trial_ends_on ? Math.max(0, Math.ceil((Date.parse(String(iso(sub.s.trial_ends_on))) - Date.parse(today)) / 86_400_000)) : null,
      currentPeriod: { start: String(iso(sub.s.current_period_start)).slice(0, 10), end: String(iso(sub.s.current_period_end)).slice(0, 10) },
      agreementRef: sub.s.agreement_ref ?? null, priced: sub.s.price_ref != null,
    } : null,
    usage: UNITS.map((u) => ({ unit: u, used: usage[u] ?? 0, licensed: sub?.limits[u] ?? null })),
    note: 'Commercial terms and prices are held in REAP agreements, not in Tropos. Usage figures are measurements for invoicing, not invoices.',
  };
}

export function registerSaas(app: Hono<Env>, deps: Deps) {
  app.get('/v1/plans/catalogue', (c) => c.json({ data: PLANS.map((p) => ({ ...p, priced: false })), note: 'No prices are held in Tropos.' }));

  // The caller's organisation (x-tropos-tenant or the first non-platform membership).
  app.get('/v1/subscription', async (c) => {
    const p = requireAuth(c);
    const tid = c.req.header('x-tropos-tenant') ?? p.memberships.find((m) => m.role !== 'platform_admin' && m.tenantId !== 'ten_public')?.tenantId;
    if (!tid || !p.memberships.some((m) => m.tenantId === tid)) throw notFound('organisation');
    // Membership verified above; counts include users (identity table, no app-role grant), so read via the reviewed path.
    const r = await deps.db.sys(async (q) => {
      const t = (await q.query<Row>('SELECT plan_id FROM tenants WHERE id=$1', [tid])).rows[0];
      const usage: Record<string, number> = {};
      for (const u of UNITS) usage[u] = await countUnit(q, tid, u);
      return { t, sub: await currentSubscription(q, tid), usage };
    });
    return c.json({ tenantId: tid, ...view(r.sub, (r.t?.plan_id as string) ?? 'consumer', r.usage, deps.now().toISOString().slice(0, 10)) });
  });

  app.get('/v1/platform/subscriptions', async (c) => {
    const p = requireAuth(c);
    if (!isPlatform(p)) throw new ApiError('forbidden', 'platform admin only');
    const rows = await deps.db.sys(async (q) => {
      const ts = (await q.query<Row>(`SELECT id, name, plan_id, status FROM tenants WHERE kind <> 'platform' ORDER BY id`)).rows;
      const out = [];
      for (const t of ts) {
        const usage: Record<string, number> = {};
        for (const u of UNITS) usage[u] = await countUnit(q, t.id as string, u);
        out.push({ tenantId: t.id, name: t.name, tenantStatus: t.status, ...view(await currentSubscription(q, t.id as string), t.plan_id as string, usage, deps.now().toISOString().slice(0, 10)) });
      }
      return out;
    });
    return c.json({ data: rows });
  });

  const SubIn = z.object({
    tenantId: z.string().regex(/^ten_[a-z0-9_]+$/), planId: z.string().max(40), bundle: z.array(z.string().max(40)).max(5).default([]),
    billingPeriod: z.enum(['monthly', 'quarterly', 'annual', 'agreement']), trialDays: z.number().int().min(1).max(90).optional(),
    agreementRef: z.string().max(80).optional(), priceRef: z.string().max(80).optional(),
    limits: z.partialRecord(z.enum(UNITS), z.number().int().min(0).max(100_000).nullable()).default({}), reason: z.string().min(10).max(500),
  });
  // Create or replace the current subscription (the previous one is cancelled, kept for history).
  app.post('/v1/platform/subscriptions', async (c) => {
    const p = requireAuth(c);
    if (!isPlatform(p)) throw new ApiError('forbidden', 'platform admin only');
    const req = await body(c, SubIn);
    for (const id of [req.planId, ...req.bundle]) if (!planById(id) || id === 'internal') throw new ApiError('unprocessable', `unknown or non-sellable plan ${id}`);
    const now = deps.now(), today = now.toISOString().slice(0, 10);
    const months = { monthly: 1, quarterly: 3, annual: 12, agreement: 12 }[req.billingPeriod];
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + months, now.getUTCDate())).toISOString().slice(0, 10);
    const trialEnd = req.trialDays ? new Date(now.getTime() + req.trialDays * 86_400_000).toISOString().slice(0, 10) : null;
    const id = newId('sub');
    await deps.db.sys(async (q) => {
      const t = (await q.query<Row>('SELECT id, kind FROM tenants WHERE id=$1', [req.tenantId])).rows[0];
      if (!t || t.kind === 'platform') throw notFound('organisation');
      await q.query(`UPDATE subscriptions SET status='cancelled', updated_at=$2 WHERE tenant_id=$1 AND status <> 'cancelled'`, [req.tenantId, now.toISOString()]);
      await q.query(`INSERT INTO subscriptions (id,tenant_id,plan_id,bundle,status,billing_period,started_on,trial_ends_on,current_period_start,current_period_end,agreement_ref,price_ref,notes,created_by,created_at,updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$7,$9,$10,$11,$12,$13,$14,$14)`,
        [id, req.tenantId, req.planId, req.bundle, trialEnd ? 'trial' : 'active', req.billingPeriod, today, trialEnd, end, req.agreementRef ?? null, req.priceRef ?? null, req.reason, p.userId, now.toISOString()]);
      for (const [unit, qty] of Object.entries(req.limits)) await q.query('INSERT INTO subscription_limits (subscription_id,unit,quantity) VALUES ($1,$2,$3)', [id, unit, qty]);
      await q.query('UPDATE tenants SET plan_id=$2 WHERE id=$1', [req.tenantId, req.planId]);
      await audit(q, c, { tenantId: req.tenantId, action: 'saas.subscription.set', category: 'config', targetType: 'subscription', targetId: id, detail: { plan: req.planId, bundle: req.bundle, limits: req.limits, trialDays: req.trialDays ?? null, reason: req.reason } });
    });
    return c.json({ id, status: trialEnd ? 'trial' : 'active', currentPeriodEnd: end, trialEndsOn: trialEnd }, 201);
  });

  const StatusIn = z.object({ status: z.enum(['active', 'past_due', 'cancelled']), reason: z.string().min(10).max(500) });
  app.post('/v1/platform/subscriptions/:id/status', async (c) => {
    const p = requireAuth(c);
    if (!isPlatform(p)) throw new ApiError('forbidden', 'platform admin only');
    const req = await body(c, StatusIn);
    const done = await deps.db.sys(async (q) => {
      const s = (await q.query<Row>('SELECT * FROM subscriptions WHERE id=$1 FOR UPDATE', [c.req.param('id')])).rows[0];
      if (!s) throw notFound('subscription');
      if (s.status === 'cancelled') throw new ApiError('conflict', 'subscription is cancelled; create a new one');
      await q.query('UPDATE subscriptions SET status=$2, updated_at=$3 WHERE id=$1', [s.id, req.status, deps.now().toISOString()]);
      await audit(q, c, { tenantId: s.tenant_id as string, action: `saas.subscription.${req.status}`, category: 'config', targetType: 'subscription', targetId: s.id as string, detail: { from: s.status, reason: req.reason } });
      return s;
    });
    return c.json({ id: done.id, status: req.status, note: 'Suspending access is a separate two-person decision (approval kind tenant_suspend).' });
  });
}
