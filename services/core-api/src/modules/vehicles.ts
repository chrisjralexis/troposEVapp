import type { Hono } from 'hono';
import { ConsentGrantRequest, freshness, STALE_AFTER_S, type DataPoint, type VehicleDto } from '@tropos/shared';
import type { Deps, Env } from './common';
import { audit, body, iso, newId, num, requireAuth } from './common';
import { ctxFor, hasPerm } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';

type Row = Record<string, unknown>;
const NOTICE_VERSION = 'privacy-notice-2026-11';

function point(value: number | null, unit: string, observedAt: string | null, provider: string | null, now: Date): DataPoint<number> {
  if (value == null || !observedAt || !provider) return { value: null, unit, source: 'reported', quality: 'missing', observedAt: null, receivedAt: null, provider: provider ?? 'none' };
  const fr = freshness(observedAt, STALE_AFTER_S.vehicleSoc, now);
  return { value, unit, source: 'reported', quality: provider.startsWith('sim.') ? 'simulated' : fr === 'live' ? 'good' : 'suspect', observedAt, receivedAt: observedAt, provider };
}

export function registerVehicles(app: Hono<Env>, deps: Deps) {
  app.get('/v1/vehicles', async (c) => {
    const p = requireAuth(c);
    const scope = c.req.query('scope') === 'tenant' ? 'tenant' : 'mine';
    if (scope === 'tenant' && !hasPerm(p, 'vehicles.read')) throw new ApiError('forbidden', 'vehicles.read required');
    const ctx = ctxFor(p, scope === 'tenant' ? 'vehicles.read' : undefined);
    const now = deps.now();
    const rows = await deps.db.tx(ctx, async (q) => {
      const vs = (await q.query<Row>(scope === 'mine'
        ? `SELECT v.* FROM vehicles v WHERE v.owner_user_id=$1 OR EXISTS (SELECT 1 FROM vehicle_assignments a WHERE a.vehicle_id=v.id AND a.user_id=$1 AND (a.valid_to IS NULL OR a.valid_to > now())) ORDER BY v.id`
        : `SELECT v.* FROM vehicles v WHERE v.owner_user_id IS NULL AND $1::text IS NOT NULL ORDER BY v.id`, [p.userId])).rows;
      const ids = vs.map((v) => v.id);
      const consents = (await q.query<Row>(`SELECT * FROM consents WHERE vehicle_id = ANY($1) AND revoked_at IS NULL`, [ids])).rows;
      const tele = (await q.query<Row>(`SELECT DISTINCT ON (t.vehicle_id) t.* FROM vehicle_telemetry t JOIN consents k ON k.id=t.consent_id AND k.revoked_at IS NULL
        WHERE t.vehicle_id = ANY($1) ORDER BY t.vehicle_id, t.observed_at DESC`, [ids])).rows;
      const assignments = (await q.query<Row>(`SELECT * FROM vehicle_assignments WHERE vehicle_id = ANY($1) AND valid_to IS NULL`, [ids])).rows;
      return { vs, consents, tele, assignments };
    });
    const data: VehicleDto[] = rows.vs.map((v) => {
      const k = rows.consents.find((x) => x.vehicle_id === v.id);
      const t = k ? rows.tele.find((x) => x.vehicle_id === v.id) : undefined;
      const scopes = (k?.scopes as string[]) ?? [];
      return {
        id: v.id as string, make: v.make as string, model: v.model as string, plate: v.plate as string, batteryKwh: num(v.battery_kwh), inlet: v.inlet as string, kmPerKwh: num(v.km_per_kwh),
        soc: point(scopes.includes('soc') && t ? num(t.soc_pct) : null, '%', iso(t?.observed_at), (t?.provider as string) ?? null, now),
        range: point(scopes.includes('range') && t ? num(t.range_km) : null, 'km', iso(t?.observed_at), (t?.provider as string) ?? null, now),
        telematics: { linked: Boolean(k), provider: (k?.provider as string) ?? null, consentId: (k?.id as string) ?? null, scopes },
        ownership: v.owner_user_id ? 'personal' : 'fleet',
        assignment: (() => { const a = rows.assignments.find((x) => x.vehicle_id === v.id); return a ? { userId: a.user_id as string, departureAt: iso(a.departure_at), requiredSocPct: a.required_soc_pct == null ? null : num(a.required_soc_pct), note: (a.note as string) ?? null } : null; })(),
      };
    });
    return c.json({ data });
  });

  app.get('/v1/consents', async (c) => {
    const p = requireAuth(c);
    const rows = (await deps.db.tx({ tenantIds: [], userId: p.userId }, (q) => q.query<Row>('SELECT * FROM consents WHERE subject_user_id=$1 ORDER BY granted_at DESC', [p.userId]))).rows;
    return c.json({ data: rows.map((r) => ({ id: r.id, vehicleId: r.vehicle_id, purpose: r.purpose, provider: r.provider, scopes: r.scopes, grantedAt: iso(r.granted_at), revokedAt: iso(r.revoked_at), noticeVersion: r.notice_version })) });
  });

  app.post('/v1/consents', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'consents.manage_own')) throw new ApiError('forbidden', 'not permitted');
    const req = await body(c, ConsentGrantRequest);
    const v = (await deps.db.tx(ctxFor(p), (q) => q.query<Row>('SELECT * FROM vehicles WHERE id=$1 AND owner_user_id=$2', [req.vehicleId, p.userId]))).rows[0];
    if (!v) throw notFound('vehicle');
    if (req.provider !== 'sim.oem' && deps.cfg.SIMULATION === 'on') throw new ApiError('unprocessable', 'only the simulated OEM provider is available in this sandbox');
    const id = newId('cns');
    await deps.db.tx({ tenantIds: [], userId: p.userId }, async (q) => {
      await q.query(`UPDATE consents SET revoked_at=now() WHERE vehicle_id=$1 AND subject_user_id=$2 AND revoked_at IS NULL`, [req.vehicleId, p.userId]);
      await q.query(`INSERT INTO consents (id,tenant_id,subject_user_id,vehicle_id,purpose,provider,scopes,notice_version) VALUES ($1,$2,$3,$4,'vehicle_telemetry',$5,$6,$7)`,
        [id, v.tenant_id, p.userId, req.vehicleId, req.provider, req.scopes, NOTICE_VERSION]);
    });
    await deps.db.sys((q) => audit(q, c, { tenantId: v.tenant_id as string, action: 'consent.granted', category: 'consent', targetType: 'vehicle', targetId: v.id as string, detail: { consentId: id, scopes: req.scopes } }));
    return c.json({ id, vehicleId: req.vehicleId, scopes: req.scopes, noticeVersion: NOTICE_VERSION }, 201);
  });

  app.post('/v1/consents/:id/revoke', async (c) => {
    const p = requireAuth(c);
    const k = (await deps.db.tx({ tenantIds: [], userId: p.userId }, (q) => q.query<Row>('SELECT * FROM consents WHERE id=$1 AND subject_user_id=$2', [c.req.param('id'), p.userId]))).rows[0];
    if (!k) throw notFound('consent');
    if (k.revoked_at) return c.json({ id: k.id, revokedAt: iso(k.revoked_at) });
    const deleted = await deps.db.sys(async (q) => {
      await q.query('UPDATE consents SET revoked_at=now() WHERE id=$1', [k.id]);
      // Data minimisation: telemetry collected under this consent is erased on revocation.
      const r = await q.query<Row>('DELETE FROM vehicle_telemetry WHERE consent_id=$1 RETURNING 1', [k.id]);
      await audit(q, c, { tenantId: k.tenant_id as string, action: 'consent.revoked', category: 'consent', targetType: 'vehicle', targetId: k.vehicle_id as string, detail: { consentId: k.id, telemetryRowsErased: r.rows.length } });
      return r.rows.length;
    });
    return c.json({ id: k.id, revokedAt: deps.now().toISOString(), telemetryRowsErased: deleted });
  });
}
