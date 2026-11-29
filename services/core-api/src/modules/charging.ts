import type { Hono, Context } from 'hono';
import { z } from 'zod';
import {
  assertTransition, ChargerCommandRequest, isCompatible, idempotencyKey, priceSession, RefundRequest, StartSessionRequest, SupportCaseRequest,
  STALE_AFTER_S, freshness, type SessionDto, type SessionState, type TariffVersion, type CommandDto,
} from '@tropos/shared';
import type { Deps, Env } from './common';
import { audit, body, idempotent, iso, newId, num, requireAuth } from './common';
import type { Queryable } from '../db/db';
import { ctxFor, hasPerm, siteAllowed, tenantsWith, type Principal } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';
import type { ChargerRef, ChargingEvent } from '../integrations/charging/types';

type Row = Record<string, unknown>;
const ACTIVE: SessionState[] = ['requested', 'authorising', 'handshake', 'charging', 'suspended', 'finishing'];
const MIN_WALLET_MINOR = 2_000; // EC$ 20 pre-authorisation floor

async function chargerRef(q: Queryable, chargerId: string, connectorNo: number): Promise<ChargerRef & { tenantId: string; siteId: string }> {
  const r = (await q.query<Row>(`SELECT c.id, c.ocpp_id, c.last_seen_at, c.tenant_id, c.site_id, k.status, k.power_kw, k.mode
    FROM chargers c JOIN connectors k ON k.charger_id=c.id WHERE c.id=$1 AND k.connector_no=$2`, [chargerId, connectorNo])).rows[0];
  if (!r) throw notFound('connector');
  return { chargerId: r.id as string, ocppId: r.ocpp_id as string, connectorNo, lastSeenAt: iso(r.last_seen_at), connectorStatus: r.status as string,
    powerKw: num(r.power_kw), mode: r.mode as 'AC', tenantId: r.tenant_id as string, siteId: r.site_id as string };
}

function tariffOf(r: Row): TariffVersion {
  return { id: r.id as string, currency: r.currency as 'XCD', energyPriceMinorPerKwh: num(r.energy_price_minor_per_kwh), idleFeeMinorPerMin: num(r.idle_fee_minor_per_min),
    idleGraceMin: num(r.idle_grace_min), sessionFeeMinor: num(r.session_fee_minor), taxRate: num(r.tax_rate), effectiveFrom: iso(r.effective_from)!, effectiveTo: iso(r.effective_to) };
}

function toDto(s: Row, tariff: TariffVersion | null, now: Date): SessionDto {
  const kwh = s.meter_start_wh != null && s.last_meter_wh != null ? (num(s.last_meter_wh) - num(s.meter_start_wh)) / 1000 : null;
  const meterAt = iso(s.last_meter_at);
  const done = s.state === 'completed';
  const price = done && tariff && s.meter_stop_wh != null ? priceSession(tariff, num(s.meter_start_wh), num(s.meter_stop_wh)) : null;
  return {
    id: s.id as string, siteId: s.site_id as string, chargerId: s.charger_id as string, connectorNo: num(s.connector_no), vehicleId: (s.vehicle_id as string) ?? null,
    state: s.state as SessionState, startedAt: iso(s.started_at), endedAt: iso(s.ended_at),
    energyKwh: { value: kwh, unit: 'kWh', source: 'measured', quality: s.simulated ? 'simulated' : 'good', observedAt: meterAt, receivedAt: meterAt, provider: 'sim.ocpp16' },
    powerKw: { value: s.state === 'charging' && s.last_power_w != null ? num(s.last_power_w) / 1000 : null, unit: 'kW', source: 'measured',
      quality: freshness(meterAt, STALE_AFTER_S.meterValue, now) === 'live' ? (s.simulated ? 'simulated' : 'good') : 'suspect', observedAt: meterAt, receivedAt: meterAt, provider: 'sim.ocpp16' },
    price, simulated: Boolean(s.simulated),
  };
}

export function registerCharging(app: Hono<Env>, deps: Deps) {
  const sysFor = (tenantId: string) => ({ tenantIds: [tenantId], userId: null });

  /** Apply adapter events to a session through the state machine. Shared by simulator polling and (future) CSMS webhooks. */
  async function applyEvents(s: Row, events: ChargingEvent[]): Promise<Row> {
    let state = s.state as SessionState;
    const patch: Row = {};
    for (const e of events) {
      if (e.type === 'status' && e.state !== state) { assertTransition(state, e.state); state = e.state; if (e.state === 'charging') patch.started_at = e.at; }
      if (e.type === 'transaction_started') { patch.meter_start_wh = e.meterStartWh; patch.last_meter_wh = e.meterStartWh; patch.last_meter_at = e.at; }
      if (e.type === 'meter') { patch.last_meter_wh = e.energyWh; patch.last_power_w = e.powerW; patch.last_meter_at = e.at; }
      if (e.type === 'transaction_stopped') { patch.meter_stop_wh = e.meterStopWh; patch.ended_at = e.at; }
    }
    if (!events.length) return s;
    const next: Row = { ...s, ...patch, state };
    await deps.db.tx(sysFor(s.tenant_id as string), (q) => q.query(
      `UPDATE charging_sessions SET state=$2, started_at=$3, meter_start_wh=$4, last_meter_wh=$5, last_power_w=$6, last_meter_at=$7, meter_stop_wh=$8, ended_at=$9 WHERE id=$1`,
      [s.id, state, next.started_at ?? null, next.meter_start_wh ?? null, next.last_meter_wh ?? null, next.last_power_w ?? null, next.last_meter_at ?? null, next.meter_stop_wh ?? null, next.ended_at ?? null]));
    return next;
  }

  async function finalise(c: Context<Env>, s: Row): Promise<Row> {
    if (s.state !== 'finishing' || s.meter_stop_wh == null) return s;
    const t = tariffOf((await deps.db.sys((q) => q.query<Row>('SELECT * FROM tariff_versions WHERE id=$1', [s.tariff_version_id]))).rows[0]!);
    const idleMin = 0;
    const p = priceSession(t, num(s.meter_start_wh), num(s.meter_stop_wh), idleMin);
    let paymentStatus: 'captured' | 'failed' | 'declined' = 'captured';
    let provider = 'wallet', providerRef: string | null = null;
    if (s.payment_method === 'card_sandbox') {
      const r = await deps.payments.capture({ amountMinor: p.gross.amountMinor, currency: p.gross.currency, reference: s.id as string, method: 'card_sandbox' });
      paymentStatus = r.status === 'captured' ? 'captured' : 'declined'; provider = deps.payments.key; providerRef = r.providerRef;
    } else if (s.payment_method === 'fleet_account') {
      provider = 'fleet_invoice';
    }
    await deps.db.sys(async (q) => {
      if (s.payment_method === 'wallet') {
        const w = (await q.query<Row>('SELECT balance_minor FROM wallets WHERE user_id=$1 FOR UPDATE', [s.user_id])).rows[0];
        if (!w || num(w.balance_minor) < p.gross.amountMinor) paymentStatus = 'failed';
        else {
          await q.query('UPDATE wallets SET balance_minor = balance_minor - $2 WHERE user_id=$1', [s.user_id, p.gross.amountMinor]);
          await q.query(`INSERT INTO ledger_entries (tenant_id,user_id,kind,amount_minor,currency,session_id) VALUES ('ten_public',$1,'charge',$2,$3,$4)`, [s.user_id, -p.gross.amountMinor, p.gross.currency, s.id]);
        }
      }
      await q.query(`UPDATE charging_sessions SET state='completed', gross_minor=$2, net_minor=$3, tax_minor=$4, currency=$5 WHERE id=$1`, [s.id, p.gross.amountMinor, p.net.amountMinor, p.tax.amountMinor, p.gross.currency]);
      await q.query(`INSERT INTO payments (id,tenant_id,session_id,user_id,provider,provider_ref,amount_minor,currency,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [newId('pay'), s.tenant_id, s.id, s.user_id, provider, providerRef, p.gross.amountMinor, p.gross.currency, paymentStatus]);
      await q.query(`UPDATE connectors SET status='available', status_observed_at=now() WHERE charger_id=$1 AND connector_no=$2 AND status='inuse'`, [s.charger_id, s.connector_no]);
      await audit(q, c, { tenantId: s.tenant_id as string, action: `session.completed.payment_${paymentStatus}`, category: 'money', targetType: 'session', targetId: s.id as string, detail: { grossMinor: p.gross.amountMinor, tariff: t.id } });
    });
    return { ...s, state: 'completed', gross_minor: p.gross.amountMinor };
  }

  async function loadSession(c: Context<Env>, id: string): Promise<Row> {
    const p = requireAuth(c);
    const s = (await deps.db.tx(ctxFor(p, 'sessions.read'), (q) => q.query<Row>('SELECT * FROM charging_sessions WHERE id=$1', [id]))).rows[0];
    if (!s) throw notFound('session');
    return s;
  }

  async function advance(c: Context<Env>, s: Row): Promise<Row> {
    if (!deps.charging.pollEvents || !ACTIVE.includes(s.state as SessionState)) return s;
    const ref = await deps.db.sys((q) => chargerRef(q, s.charger_id as string, num(s.connector_no)));
    const ev = deps.charging.pollEvents({ id: s.id as string, startedAt: iso(s.started_at), requestedAt: iso(s.requested_at)!, meterStartWh: s.meter_start_wh == null ? null : num(s.meter_start_wh),
      lastMeterWh: s.last_meter_wh == null ? null : num(s.last_meter_wh), state: s.state as string, stopRequestedAt: iso(s.stop_requested_at) }, ref, deps.now());
    let next = await applyEvents(s, ev);
    if (ev.some((e) => e.type === 'transaction_stopped')) {
      assertTransition(next.state as SessionState, 'finishing');
      next = { ...next, state: 'finishing' };
      next = await finalise(c, next);
    }
    return next;
  }

  async function respond(c: Context<Env>, s: Row) {
    const t = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM tariff_versions WHERE id=$1', [s.tariff_version_id]))).rows[0];
    return { ...toDto(s, t ? tariffOf(t) : null, deps.now()), failureReason: (s.failure_reason as string) ?? null };
  }

  // ── Sessions ───────────────────────────────────────────────────────────
  app.post('/v1/sessions', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'sessions.start')) throw new ApiError('forbidden', 'not permitted to start sessions');
    const req = await body(c, StartSessionRequest);
    const out = await idempotent(deps, p, 'POST /v1/sessions', req.idempotencyKey, req, async () => {
      const ctx = ctxFor(p);
      const site = (await deps.db.tx(ctx, (q) => q.query<Row>('SELECT * FROM sites WHERE id=$1', [req.siteId]))).rows[0];
      if (!site) throw notFound('site');
      if (site.lifecycle !== 'live') throw new ApiError('unprocessable', 'site is not live yet');
      if (site.access === 'restricted' && !p.memberships.some((m) => m.tenantId === site.tenant_id)) throw new ApiError('forbidden', 'restricted site');
      const charger = (await deps.db.tx(ctx, (q) => q.query<Row>('SELECT id FROM chargers WHERE site_id=$1 ORDER BY id LIMIT 1', [req.siteId]))).rows[0];
      if (!charger) throw notFound('charger');
      const ref = await deps.db.sys((q) => chargerRef(q, charger.id as string, req.connectorNo));
      let vehicleTenant: string | null = null;
      if (req.vehicleId) {
        const v = (await deps.db.tx(ctx, (q) => q.query<Row>('SELECT * FROM vehicles WHERE id=$1', [req.vehicleId]))).rows[0];
        if (!v) throw notFound('vehicle');
        const conn = (await deps.db.sys((q) => q.query<Row>('SELECT standard FROM connectors WHERE charger_id=$1 AND connector_no=$2', [ref.chargerId, req.connectorNo]))).rows[0]!;
        if (!isCompatible(v.inlet as string, conn.standard as string)) throw new ApiError('unprocessable', `${v.model} (${v.inlet}) cannot use a ${conn.standard} connector`);
        vehicleTenant = v.tenant_id as string;
      }
      if (req.paymentMethod === 'fleet_account' && !(vehicleTenant && p.memberships.some((m) => m.tenantId === vehicleTenant && m.role === 'fleet_driver')))
        throw new ApiError('forbidden', 'fleet account requires an assigned fleet vehicle');
      if (req.paymentMethod === 'wallet') {
        const w = (await deps.db.tx(ctxFor(p), (q) => q.query<Row>('SELECT balance_minor FROM wallets WHERE user_id=$1', [p.userId]))).rows[0];
        if (!w || num(w.balance_minor) < MIN_WALLET_MINOR) throw new ApiError('unprocessable', 'payment_declined: wallet balance below EC$ 20.00', { reason: 'insufficient_balance' });
      }
      const tariff = (await deps.db.sys((q) => q.query<Row>(`SELECT id FROM tariff_versions WHERE site_id=$1 AND effective_from <= now() AND (effective_to IS NULL OR effective_to > now()) ORDER BY effective_from DESC LIMIT 1`, [req.siteId]))).rows[0];
      if (!tariff) throw new ApiError('unprocessable', 'no active tariff for site');

      const result = await deps.charging.remoteStart(ref, 'pending');
      const id = newId('ses');
      const state: SessionState = result.state === 'accepted' ? 'authorising' : 'failed';
      const now = deps.now().toISOString();
      await deps.db.tx(ctxFor(p), (q) => q.query(
        `INSERT INTO charging_sessions (id,tenant_id,driver_tenant_id,user_id,vehicle_id,site_id,charger_id,connector_no,state,tariff_version_id,payment_method,requested_at,failure_reason,simulated)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [id, site.tenant_id, vehicleTenant ?? 'ten_public', p.userId, req.vehicleId ?? null, req.siteId, ref.chargerId, req.connectorNo, state, tariff.id, req.paymentMethod, now, state === 'failed' ? result.detail : null, deps.charging.simulated]));
      await deps.db.tx(sysFor(site.tenant_id as string), async (q) => {
        if (state === 'failed') await q.query(`UPDATE charging_sessions SET ended_at=$2 WHERE id=$1`, [id, now]);
        if (state === 'authorising') await q.query(`UPDATE connectors SET status='inuse', status_observed_at=$3 WHERE charger_id=$1 AND connector_no=$2`, [ref.chargerId, req.connectorNo, now]);
        await audit(q, c, { tenantId: site.tenant_id as string, action: `session.start.${result.state}`, category: 'charger', targetType: 'session', targetId: id, detail: { charger: ref.ocppId, connector: req.connectorNo } });
      });
      const s = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM charging_sessions WHERE id=$1', [id]))).rows[0]!;
      return { status: 201, body: await respond(c, s) };
    });
    return c.json(out.body, out.status as 201);
  });

  app.get('/v1/sessions', async (c) => {
    const p = requireAuth(c);
    const scope = c.req.query('scope') === 'tenant' ? 'tenant' : 'mine';
    const limit = Math.min(200, Math.max(1, Number(c.req.query('limit') ?? 50) || 50));
    if (scope === 'tenant' && !hasPerm(p, 'sessions.read')) throw new ApiError('forbidden', 'sessions.read required');
    const rows = (await deps.db.tx(ctxFor(p, scope === 'tenant' ? 'sessions.read' : undefined), (q) => q.query<Row>(
      scope === 'mine' ? 'SELECT s.*, st.name AS site_name FROM charging_sessions s JOIN sites st ON st.id=s.site_id WHERE s.user_id=$1 ORDER BY requested_at DESC LIMIT $2'
        : 'SELECT s.*, st.name AS site_name FROM charging_sessions s JOIN sites st ON st.id=s.site_id ORDER BY requested_at DESC LIMIT $1',
      scope === 'mine' ? [p.userId, limit] : [limit]))).rows;
    return c.json({ data: rows.map((s) => ({ id: s.id, siteId: s.site_id, siteName: s.site_name, state: s.state, vehicleId: s.vehicle_id, requestedAt: iso(s.requested_at), endedAt: iso(s.ended_at),
      energyKwh: s.meter_stop_wh != null ? (num(s.meter_stop_wh) - num(s.meter_start_wh)) / 1000 : null,
      gross: s.gross_minor != null ? { amountMinor: num(s.gross_minor), currency: s.currency } : null, simulated: s.simulated })) });
  });

  app.get('/v1/sessions/:id', async (c) => {
    const s = await advance(c, await loadSession(c, c.req.param('id')));
    return c.json(await respond(c, s));
  });

  app.post('/v1/sessions/:id/stop', async (c) => {
    const p = requireAuth(c);
    let s = await advance(c, await loadSession(c, c.req.param('id')));
    const own = s.user_id === p.userId;
    if (!own && !hasPerm(p, 'chargers.command', s.tenant_id as string)) throw new ApiError('forbidden', 'only the driver or operator can stop this session');
    if (!['charging', 'suspended', 'handshake', 'authorising'].includes(s.state as string)) throw new ApiError('conflict', `session is ${s.state}`);
    const ref = await deps.db.sys((q) => chargerRef(q, s.charger_id as string, num(s.connector_no)));
    const r = await deps.charging.remoteStop(ref, s.id as string);
    if (r.state !== 'accepted') {
      await deps.db.tx(sysFor(s.tenant_id as string), (q) => audit(q, c, { tenantId: s.tenant_id as string, action: `session.stop.${r.state}`, category: 'charger', targetType: 'session', targetId: s.id as string }));
      throw new ApiError('upstream_unavailable', r.detail);
    }
    if (s.state === 'authorising' || s.state === 'handshake') {
      // Cancelled before energy flowed.
      await deps.db.tx(sysFor(s.tenant_id as string), async (q) => {
        await q.query(`UPDATE charging_sessions SET state='failed', failure_reason='cancelled by driver', ended_at=now() WHERE id=$1`, [s.id]);
        await q.query(`UPDATE connectors SET status='available' WHERE charger_id=$1 AND connector_no=$2 AND status='inuse'`, [s.charger_id, s.connector_no]);
      });
      s = { ...s, state: 'failed', failure_reason: 'cancelled by driver' };
      return c.json(await respond(c, s));
    }
    const at = deps.now().toISOString();
    await deps.db.tx(sysFor(s.tenant_id as string), (q) => q.query('UPDATE charging_sessions SET stop_requested_at=$2 WHERE id=$1', [s.id, at]));
    s = await advance(c, { ...s, stop_requested_at: at });
    return c.json(await respond(c, s));
  });

  // ── Chargers & commands (operator) ───────────────────────────────────
  app.get('/v1/chargers', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'chargers.read')) throw new ApiError('forbidden', 'chargers.read required');
    const rows = (await deps.db.tx(ctxFor(p, 'chargers.read'), (q) => q.query<Row>(
      `SELECT c.*, s.name AS site_name, s.tenant_id AS site_tenant,
        (SELECT json_agg(json_build_object('connectorNo',k.connector_no,'standard',k.standard,'powerKw',k.power_kw,'mode',k.mode,'status',k.status,'note',k.note) ORDER BY k.connector_no) FROM connectors k WHERE k.charger_id=c.id) AS connectors
       FROM chargers c JOIN sites s ON s.id=c.site_id WHERE c.tenant_id = ANY($1) OR $2 ORDER BY c.id`,
      [tenantsWith(p, 'chargers.read') === '*' ? [] : tenantsWith(p, 'chargers.read'), tenantsWith(p, 'chargers.read') === '*']))).rows;
    const now = deps.now();
    return c.json({ data: rows.map((r) => ({ id: r.id, ocppId: r.ocpp_id, siteId: r.site_id, siteName: r.site_name, protocol: r.protocol, adapter: r.adapter,
      lastSeenAt: iso(r.last_seen_at), freshness: freshness(iso(r.last_seen_at), STALE_AFTER_S.chargerStatus, now), connectors: r.connectors ?? [] })) });
  });

  app.post('/v1/chargers/:id/commands', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, ChargerCommandRequest);
    const ch = (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id, site_id FROM chargers WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!ch || !hasPerm(p, 'chargers.command', ch.tenant_id as string) || !siteAllowed(p, 'chargers.command', ch.tenant_id as string, ch.site_id as string)) throw notFound('charger');
    const out = await idempotent(deps, p, `POST /v1/chargers/${ch.id}/commands`, req.idempotencyKey, req, async () => {
      const id = newId('cmd');
      const ctx = { tenantIds: [ch.tenant_id as string], userId: p.userId };
      await deps.db.tx(ctx, (q) => q.query(`INSERT INTO charger_commands (id,tenant_id,charger_id,connector_no,command,state,requested_by,reason) VALUES ($1,$2,$3,$4,$5,'submitted',$6,$7)`,
        [id, ch.tenant_id, ch.id, req.connectorNo ?? null, req.command, p.userId, req.reason ?? null]));
      const ref = await deps.db.sys((q) => chargerRef(q, ch.id as string, req.connectorNo ?? 1));
      const r = await deps.charging.command(ref, req.command);
      let final: CommandDto['state'] = r.state;
      await deps.db.tx(ctx, async (q) => {
        await q.query(`UPDATE charger_commands SET state=$2, detail=$3, updated_at=now() WHERE id=$1`, [id, r.state, r.detail]);
        if (r.state === 'accepted' && deps.charging.simulated) {
          // Simulated effect, then confirmation. A real adapter completes on StatusNotification.
          if (req.command === 'hard_reset') await q.query(`UPDATE connectors SET status='available', note=NULL, status_observed_at=now() WHERE charger_id=$1 AND status='faulted'`, [ch.id]);
          if (req.command === 'unlock_connector') await q.query(`UPDATE connectors SET note=NULL WHERE charger_id=$1 AND connector_no=$2`, [ch.id, req.connectorNo ?? 1]);
          if (req.command === 'change_availability') await q.query(`UPDATE connectors SET status = CASE WHEN status='offline' THEN 'available' ELSE 'offline' END WHERE charger_id=$1 AND connector_no=$2 AND status IN ('available','offline')`, [ch.id, req.connectorNo ?? 1]);
          await q.query(`UPDATE chargers SET last_seen_at=now() WHERE id=$1 AND $2`, [ch.id, req.command !== 'change_availability']);
          await q.query(`UPDATE charger_commands SET state='completed', updated_at=now() WHERE id=$1`, [id]);
          final = 'completed';
        }
        await audit(q, c, { tenantId: ch.tenant_id as string, action: `charger.command.${req.command}.${final}`, category: 'charger', targetType: 'charger', targetId: ch.id as string, detail: { commandId: id } });
      });
      const row = (await deps.db.tx(ctx, (q) => q.query<Row>('SELECT * FROM charger_commands WHERE id=$1', [id]))).rows[0]!;
      const dto: CommandDto = { id, chargerId: ch.id as string, command: req.command, state: row.state as CommandDto['state'], createdAt: iso(row.created_at)!, updatedAt: iso(row.updated_at)!, detail: row.detail as string };
      return { status: 202, body: dto };
    });
    return c.json(out.body, out.status as 202);
  });

  app.get('/v1/commands/:id', async (c) => {
    const p = requireAuth(c);
    const r = (await deps.db.tx(ctxFor(p, 'chargers.command'), (q) => q.query<Row>('SELECT * FROM charger_commands WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!r) throw notFound('command');
    return c.json({ id: r.id, chargerId: r.charger_id, command: r.command, state: r.state, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at), detail: r.detail });
  });

  // ── Wallet & payments ────────────────────────────────────────────────
  app.get('/v1/wallet', async (c) => {
    const p = requireAuth(c);
    const r = await deps.db.tx(ctxFor(p), async (q) => ({
      w: (await q.query<Row>('SELECT * FROM wallets WHERE user_id=$1', [p.userId])).rows[0],
      l: (await q.query<Row>('SELECT kind, amount_minor, currency, session_id, created_at FROM ledger_entries WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50', [p.userId])).rows,
    }));
    return c.json({ balance: { amountMinor: num(r.w?.balance_minor), currency: (r.w?.currency as string) ?? 'XCD' }, ledger: r.l.map((e) => ({ ...e, amount_minor: num(e.amount_minor), created_at: iso(e.created_at) })), simulated: deps.payments.simulated });
  });

  const Topup = z.object({ amountMinor: z.number().int().min(1_000).max(100_000), idempotencyKey });
  app.post('/v1/wallet/topups', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Topup);
    const out = await idempotent(deps, p, 'POST /v1/wallet/topups', req.idempotencyKey, req, async () => {
      const r = await deps.payments.capture({ amountMinor: req.amountMinor, currency: 'XCD', reference: `topup:${p.userId}`, method: 'card_sandbox' });
      if (r.status !== 'captured') return { status: 402, body: { error: { code: 'unprocessable', message: r.detail, correlationId: c.get('cid') } } as unknown };
      await deps.db.sys(async (q) => {
        await q.query(`INSERT INTO wallets (user_id, tenant_id, currency, balance_minor) VALUES ($1,'ten_public','XCD',0) ON CONFLICT DO NOTHING`, [p.userId]);
        await q.query('UPDATE wallets SET balance_minor = balance_minor + $2 WHERE user_id=$1', [p.userId, req.amountMinor]);
        const payId = newId('pay');
        await q.query(`INSERT INTO payments (id,tenant_id,user_id,provider,provider_ref,amount_minor,currency,status) VALUES ($1,'ten_public',$2,$3,$4,$5,'XCD','captured')`, [payId, p.userId, deps.payments.key, r.providerRef, req.amountMinor]);
        await q.query(`INSERT INTO ledger_entries (tenant_id,user_id,kind,amount_minor,currency,payment_id) VALUES ('ten_public',$1,'topup',$2,'XCD',$3)`, [p.userId, req.amountMinor, payId]);
        await audit(q, c, { tenantId: 'ten_public', action: 'wallet.topup', category: 'money', targetType: 'wallet', targetId: p.userId, detail: { amountMinor: req.amountMinor } });
      });
      const w = (await deps.db.sys((q) => q.query<Row>('SELECT balance_minor FROM wallets WHERE user_id=$1', [p.userId]))).rows[0]!;
      return { status: 201, body: { balance: { amountMinor: num(w.balance_minor), currency: 'XCD' }, simulated: deps.payments.simulated } as unknown };
    });
    return c.json(out.body as object, out.status as 201);
  });

  app.post('/v1/payments/:id/refunds', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, RefundRequest);
    const pay = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM payments WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!pay || !hasPerm(p, 'payments.refund', pay.tenant_id as string)) throw notFound('payment');
    const out = await idempotent(deps, p, `POST /v1/payments/${pay.id}/refunds`, req.idempotencyKey, req, async () => {
      // Authorised above (payments.refund on the payment's tenant). Runs privileged because a refund
      // moves money across tenants (operator → consumer wallet) and must be atomic.
      return deps.db.sys(async (q) => {
        const refunded = num((await q.query<Row>(`SELECT coalesce(sum(amount_minor),0) AS s FROM refunds WHERE payment_id=$1 AND state IN ('approved','processed')`, [pay.id])).rows[0]!.s);
        if (!['captured', 'partially_refunded'].includes(pay.status as string)) throw new ApiError('conflict', `payment is ${pay.status}`);
        if (refunded + req.amountMinor > num(pay.amount_minor)) throw new ApiError('unprocessable', 'refund exceeds captured amount', { refundableMinor: num(pay.amount_minor) - refunded });
        const r = pay.provider === 'wallet' ? { status: 'processed' as const } : await deps.payments.refund({ providerRef: (pay.provider_ref as string) ?? '', amountMinor: req.amountMinor, currency: pay.currency as string, reference: pay.id as string });
        const id = newId('rfd');
        await q.query(`INSERT INTO refunds (id,tenant_id,payment_id,amount_minor,reason,actor_user_id,state) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [id, pay.tenant_id, pay.id, req.amountMinor, req.reason, p.userId, r.status === 'processed' ? 'processed' : 'requested']);
        const full = refunded + req.amountMinor === num(pay.amount_minor);
        await q.query(`UPDATE payments SET status=$2 WHERE id=$1`, [pay.id, full ? 'refunded' : 'partially_refunded']);
        if (pay.provider === 'wallet' && pay.user_id) {
          await q.query('UPDATE wallets SET balance_minor = balance_minor + $2 WHERE user_id=$1', [pay.user_id, req.amountMinor]);
          await q.query(`INSERT INTO ledger_entries (tenant_id,user_id,kind,amount_minor,currency,payment_id) VALUES ('ten_public',$1,'refund',$2,$3,$4)`, [pay.user_id, req.amountMinor, pay.currency, pay.id]);
        }
        await audit(q, c, { tenantId: pay.tenant_id as string, action: 'payment.refund', category: 'money', targetType: 'payment', targetId: pay.id as string, detail: { refundId: id, amountMinor: req.amountMinor } });
        return { status: 201, body: { id, paymentId: pay.id, amountMinor: req.amountMinor, state: 'processed', paymentStatus: full ? 'refunded' : 'partially_refunded' } };
      });
    });
    return c.json(out.body, out.status as 201);
  });

  // ── Support ──────────────────────────────────────────────────────────
  app.post('/v1/support/cases', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, SupportCaseRequest);
    let tenantId = 'ten_reap';
    if (req.siteId) {
      const s = (await deps.db.tx(ctxFor(p), (q) => q.query<Row>('SELECT tenant_id FROM sites WHERE id=$1', [req.siteId]))).rows[0];
      if (!s) throw notFound('site');
      tenantId = s.tenant_id as string;
    }
    const id = newId('sup');
    await deps.db.tx({ tenantIds: [tenantId], userId: p.userId }, async (q) => {
      await q.query(`INSERT INTO support_cases (id,tenant_id,reporter_user_id,category,site_id,session_id,description) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [id, tenantId, p.userId, req.category, req.siteId ?? null, req.sessionId ?? null, req.description]);
      await audit(q, c, { tenantId, action: 'support.case.created', category: 'support', targetType: 'support_case', targetId: id });
    });
    return c.json({ id, state: 'open', routedTo: tenantId }, 201);
  });

  app.get('/v1/support/cases', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'support.manage')) throw new ApiError('forbidden', 'support.manage required');
    const rows = (await deps.db.tx(ctxFor(p, 'support.manage'), (q) => q.query<Row>('SELECT id, tenant_id, category, site_id, session_id, state, created_at FROM support_cases ORDER BY created_at DESC LIMIT 100'))).rows;
    return c.json({ data: rows.map((r) => ({ ...r, created_at: iso(r.created_at) })) });
  });
}
