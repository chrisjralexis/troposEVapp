import type { Hono } from 'hono';
import { healthChecks } from '../services/monitor';
import { profileOf } from '../config';
import type { Deps, Env } from './common';
import { audit, iso, num, requireAuth } from './common';
import { ctxFor, hasPerm } from '../auth/principal';
import { ApiError } from '../http/errors';

type Row = Record<string, unknown>;

export function registerAdmin(app: Hono<Env>, deps: Deps) {
  app.get('/v1/audit-events', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'audit.read')) throw new ApiError('forbidden', 'audit.read required');
    const category = c.req.query('category');
    const rows = (await deps.db.tx(ctxFor(p, 'audit.read'), (q) => q.query<Row>(
      `SELECT id, tenant_id, actor_user_id, actor_role, action, category, target_type, target_id, correlation_id, detail, occurred_at FROM audit_events
       WHERE ($1::text IS NULL OR category=$1) ORDER BY occurred_at DESC, id DESC LIMIT 200`, [category ?? null]))).rows;
    return c.json({ data: rows.map((r) => ({ ...r, id: num(r.id), occurred_at: iso(r.occurred_at) })) });
  });

  app.get('/v1/tenants', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'tenants.manage')) throw new ApiError('forbidden', 'tenants.manage required');
    const rows = (await deps.db.query<Row>(`SELECT t.id, t.slug, t.name, t.kind, t.territory, t.plan_id, t.products,
      (SELECT count(*) FROM memberships m WHERE m.tenant_id=t.id) members FROM tenants t ORDER BY t.id`)).rows;
    return c.json({ data: rows.map((r) => ({ ...r, members: num(r.members) })) });
  });

  app.get('/v1/users', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'users.manage')) throw new ApiError('forbidden', 'users.manage required');
    const tenants = p.memberships.filter((m) => m.role === 'org_admin' || m.role === 'platform_admin').map((m) => m.tenantId);
    const all = p.memberships.some((m) => m.role === 'platform_admin');
    const rows = (await deps.db.query<Row>(`SELECT u.id, u.display_name, u.mfa_enrolled, m.tenant_id, m.role, m.site_ids FROM memberships m JOIN users u ON u.id=m.user_id
      WHERE $1 OR m.tenant_id = ANY($2) ORDER BY m.tenant_id, u.id`, [all, tenants])).rows;
    return c.json({ data: rows });
  });

  app.get('/v1/system/health', async (c) => {
    const p = requireAuth(c);
    if (!p.memberships.some((m) => m.role === 'platform_admin')) throw new ApiError('forbidden', 'platform admin only');
    const r = await deps.db.sys(async (q) => ({
      integrations: (await q.query<Row>(`SELECT adapter, status, count(*) n FROM integration_connections GROUP BY 1,2 ORDER BY 1`)).rows,
      chargers: (await q.query<Row>(`SELECT count(*) n, count(*) FILTER (WHERE last_seen_at > now() - interval '15 minutes') online FROM chargers`)).rows[0]!,
      lastEnergy: (await q.query<Row>(`SELECT max(interval_start) t FROM energy_intervals`)).rows[0]!,
    }));
    const checks = await healthChecks(deps);
    return c.json({
      status: checks.every((x) => x.ok) ? 'ok' : 'degraded', checks, jobs: await deps.jobs.stats(),
      rateLimitStore: deps.cfg.RATE_LIMIT_STORE, profile: profileOf(deps.cfg),
      database: deps.db.kind, simulation: deps.charging.simulated,
      chargers: { total: num(r.chargers.n), online: num(r.chargers.online) },
      energyLatestInterval: iso(r.lastEnergy.t),
      integrations: r.integrations.map((i) => ({ adapter: i.adapter, status: i.status, count: num(i.n) })),
    });
  });
}

export function registerJobsAdmin(app: Hono<Env>, deps: Deps) {
  app.post('/v1/system/jobs/:id/retry', async (c) => {
    const p = requireAuth(c);
    if (!p.memberships.some((m) => m.role === 'platform_admin')) throw new ApiError('forbidden', 'platform admin only');
    if (!(await deps.jobs.retry(Number(c.req.param('id'))))) throw new ApiError('not_found', 'dead job not found');
    await deps.db.sys((q) => audit(q, c, { tenantId: null, action: 'system.job.retried', category: 'config', targetType: 'job', targetId: c.req.param('id') }));
    return c.json({ requeued: true });
  });
}
