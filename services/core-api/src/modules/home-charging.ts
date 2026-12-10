// C.9.4.6: the driver's MANUAL home-charging log. Everything here is what the driver typed: it is labelled
// "manual" in every response and is never merged into measured public-charging figures. There is no home charger
// integration; a future connected charger will be a separate, reviewed source.
import type { Hono } from 'hono';
import { z } from 'zod';
import type { Deps, Env } from './common';
import type { Queryable } from '../db/db';
import { audit, body, iso, newId, requireAuth } from './common';
import { ctxFor } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';

type Row = Record<string, unknown>;

const Entry = z.object({
  vehicleId: z.string().min(1).max(64).nullable().optional(),
  startedAt: z.string().datetime({ offset: true }),
  endedAt: z.string().datetime({ offset: true }).nullable().optional(),
  energyKwh: z.number().positive().max(300),
  tariffMinorPerKwh: z.number().int().min(0).max(100000).nullable().optional(),
  costMinor: z.number().int().min(0).max(10_000_000).nullable().optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).nullable().optional(),
  note: z.string().max(280).nullable().optional(),
}).strict();
type EntryIn = z.infer<typeof Entry>;

const dto = (r: Row) => ({
  id: r.id as string, vehicleId: (r.vehicle_id as string | null) ?? null,
  startedAt: iso(r.started_at)!, endedAt: iso(r.ended_at),
  energyKwh: Number(r.energy_kwh),
  tariffMinorPerKwh: r.tariff_minor_per_kwh == null ? null : Number(r.tariff_minor_per_kwh),
  costMinor: r.cost_minor == null ? null : Number(r.cost_minor),
  currency: (r.currency as string | null)?.trim() ?? null,
  note: (r.note as string | null) ?? null,
  source: 'manual' as const, createdAt: iso(r.created_at)!, updatedAt: iso(r.updated_at)!,
});

/** Validates the cross-field rules the database also enforces, with a message the driver can act on. */
function check(e: EntryIn, now: Date) {
  const start = new Date(e.startedAt);
  if (start.getTime() > now.getTime() + 5 * 60_000) throw new ApiError('bad_request', 'a home-charging entry cannot start in the future');
  if (e.endedAt) {
    const end = new Date(e.endedAt);
    if (end <= start) throw new ApiError('bad_request', 'the end must be after the start');
    if (end.getTime() - start.getTime() > 72 * 3600_000) throw new ApiError('bad_request', 'one entry covers at most 72 hours; record longer periods as separate entries');
  }
  const priced = e.tariffMinorPerKwh != null || e.costMinor != null;
  if (priced && !e.currency) throw new ApiError('bad_request', 'a tariff or cost needs its currency');
  if (!priced && e.currency) throw new ApiError('bad_request', 'a currency was given without a tariff or cost');
}

export function registerHomeCharging(app: Hono<Env>, deps: Deps) {
  // Runs in the caller's own row-level-security context: a vehicle the caller cannot see cannot be referenced.
  const ownVehicle = async (q: Queryable, userId: string, vehicleId: string | null | undefined) => {
    if (!vehicleId) return;
    const ok = (await q.query<Row>(
      `SELECT 1 FROM vehicles v WHERE v.id=$1 AND v.archived_at IS NULL AND (v.owner_user_id=$2 OR EXISTS (SELECT 1 FROM vehicle_assignments a WHERE a.vehicle_id=v.id AND a.user_id=$2 AND (a.valid_to IS NULL OR a.valid_to > now())))`,
      [vehicleId, userId])).rows[0];
    if (!ok) throw new ApiError('bad_request', 'vehicle not found in your garage');
  };

  app.get('/v1/me/home-charging', async (c) => {
    const p = requireAuth(c);
    const rows = (await deps.db.tx(ctxFor(p), (q) => q.query<Row>(
      `SELECT * FROM home_charging_entries WHERE user_id=$1 ORDER BY started_at DESC, id LIMIT 500`, [p.userId]))).rows;
    const entries = rows.map(dto);
    const byCurrency = new Map<string, { entries: number; costMinor: number }>();
    for (const e of entries) {
      if (e.costMinor == null || !e.currency) continue;
      const b = byCurrency.get(e.currency) ?? { entries: 0, costMinor: 0 }; b.entries++; b.costMinor += e.costMinor; byCurrency.set(e.currency, b);
    }
    return c.json({
      data: entries,
      totals: {
        entries: entries.length,
        energyKwh: entries.length ? Math.round(entries.reduce((a, e) => a + e.energyKwh, 0) * 1000) / 1000 : null,
        uncostedEntries: entries.filter((e) => e.costMinor == null).length,
        costByCurrency: [...byCurrency.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([currency, v]) => ({ currency, ...v })),
      },
      source: 'manual',
      basis: 'Entered by you. Tropos does not measure home charging: these figures are your own records and are never added to measured public-charging totals. Costs are listed per currency, never combined.',
    });
  });

  app.post('/v1/me/home-charging', async (c) => {
    const p = requireAuth(c);
    const e = await body(c, Entry);
    check(e, deps.now());
    const id = newId('hce');
    const row = await deps.db.tx(ctxFor(p), async (q) => {
      await ownVehicle(q, p.userId, e.vehicleId);
      const r = (await q.query<Row>(
        `INSERT INTO home_charging_entries (id, user_id, vehicle_id, started_at, ended_at, energy_kwh, tariff_minor_per_kwh, cost_minor, currency, note)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [id, p.userId, e.vehicleId ?? null, e.startedAt, e.endedAt ?? null, e.energyKwh, e.tariffMinorPerKwh ?? null, e.costMinor ?? null, e.currency ?? null, e.note ?? null])).rows[0]!;
      await audit(q, c, { tenantId: null, action: 'home_charging.recorded', category: 'data_access', targetType: 'home_charging_entry', targetId: id });
      return r;
    });
    return c.json(dto(row), 201);
  });

  app.post('/v1/me/home-charging/:id', async (c) => {
    const p = requireAuth(c);
    const e = await body(c, Entry);
    check(e, deps.now());
    const row = await deps.db.tx(ctxFor(p), async (q) => {
      await ownVehicle(q, p.userId, e.vehicleId);
      const r = (await q.query<Row>(
        `UPDATE home_charging_entries SET vehicle_id=$3, started_at=$4, ended_at=$5, energy_kwh=$6, tariff_minor_per_kwh=$7, cost_minor=$8, currency=$9, note=$10, updated_at=now()
         WHERE id=$1 AND user_id=$2 RETURNING *`,
        [c.req.param('id'), p.userId, e.vehicleId ?? null, e.startedAt, e.endedAt ?? null, e.energyKwh, e.tariffMinorPerKwh ?? null, e.costMinor ?? null, e.currency ?? null, e.note ?? null])).rows[0];
      if (r) await audit(q, c, { tenantId: null, action: 'home_charging.edited', category: 'data_access', targetType: 'home_charging_entry', targetId: r.id as string });
      return r;
    });
    if (!row) throw notFound();
    return c.json(dto(row));
  });

  app.post('/v1/me/home-charging/:id/delete', async (c) => {
    const p = requireAuth(c);
    const gone = await deps.db.tx(ctxFor(p), async (q) => {
      const r = (await q.query<Row>(`DELETE FROM home_charging_entries WHERE id=$1 AND user_id=$2 RETURNING id`, [c.req.param('id'), p.userId])).rows[0];
      if (r) await audit(q, c, { tenantId: null, action: 'home_charging.deleted', category: 'data_access', targetType: 'home_charging_entry', targetId: r.id as string });
      return !!r;
    });
    if (!gone) throw notFound();
    return c.json({ id: c.req.param('id'), deleted: true });
  });
}
