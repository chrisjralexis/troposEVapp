// Synthetic development seed. Idempotent: wipes and reloads fixture tenants.
// Single source: @tropos/shared/fixtures (the same data the Driver app ships).
import { CHARGING_SITES, ENERGY_SITES, FLEET_ASSIGNMENTS, NETWORK_TENANT, TENANTS, USERS, VEHICLES } from '@tropos/shared/fixtures';
import { priceSession, tariffFromDecimal } from '@tropos/shared';
import type { Db, Queryable } from './db';
import { generateIntervals, SYNTHETIC_SCENARIOS } from '../integrations/energy/synthetic';

async function insertMany(q: Queryable, table: string, cols: string[], rows: unknown[][], chunk = 400) {
  for (let i = 0; i < rows.length; i += chunk) {
    const part = rows.slice(i, i + chunk);
    const params: unknown[] = [];
    const values = part.map((r) => `(${r.map((v) => { params.push(v); return `$${params.length}`; }).join(',')})`).join(',');
    await q.query(`INSERT INTO ${table} (${cols.join(',')}) VALUES ${values}`, params);
  }
}

const OCPP_ABBR = (id: string) => id.replace(/^(reap|gp|gog)-/, '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6);

export interface SeedOptions { now?: Date; energyDays?: number }

export async function seed(db: Db, opts: SeedOptions = {}) {
  const now = opts.now ?? new Date();
  const energyDays = opts.energyDays ?? 35;
  await db.sys(async (q) => {
    await q.query(`TRUNCATE tenants, users, memberships, departments, audit_events, idempotency_keys, sites, chargers, connectors,
      tariff_versions, vehicles, vehicle_assignments, consents, charging_sessions, charger_commands, wallets, ledger_entries, payments,
      refunds, support_cases, portfolios, energy_sites, energy_devices, integration_connections, alarms, work_orders, documents,
      energy_intervals, device_readings, session_meter_values, vehicle_telemetry CASCADE`);

    await insertMany(q, 'tenants', ['id', 'slug', 'name', 'kind', 'territory', 'plan_id', 'products'],
      TENANTS.map((t) => [t.id, t.slug, t.name, t.kind, t.territory, t.plan, t.products]));
    await insertMany(q, 'users', ['id', 'email', 'display_name', 'mfa_enrolled'],
      USERS.map((u) => [u.id, u.email, u.displayName, u.memberships.some((m) => m.role === 'platform_admin')]));
    await insertMany(q, 'memberships', ['tenant_id', 'user_id', 'role', 'site_ids'],
      USERS.flatMap((u) => u.memberships.map((m) => [m.tenantId, u.id, m.role, m.siteIds ?? null])));
    await insertMany(q, 'departments', ['id', 'tenant_id', 'name', 'budget_minor'], [
      ['dep_gog_health', 'ten_gog', 'Ministry of Health', 1_200_000], ['dep_gog_infra', 'ten_gog', 'Ministry of Infrastructure', 900_000],
      ['dep_gog_police', 'ten_gog', 'Royal Grenada Police Force', 1_500_000],
    ]);

    // ── Energy (sites first: charging sites reference them) ─────────────
    const portfolios = [...new Map(ENERGY_SITES.map((s) => [`${s.tenantId}|${s.portfolio}`, s])).values()];
    await insertMany(q, 'portfolios', ['id', 'tenant_id', 'name'],
      portfolios.map((s, i) => [`pf_${i + 1}`, s.tenantId, s.portfolio]));
    const pfId = (s: (typeof ENERGY_SITES)[number]) => `pf_${portfolios.findIndex((p) => p.tenantId === s.tenantId && p.portfolio === s.portfolio) + 1}`;
    await insertMany(q, 'energy_sites', ['id', 'tenant_id', 'portfolio_id', 'name', 'segment', 'parish', 'lat', 'lng', 'dc_kwp', 'commissioned_on', 'ref_yield_kwh_per_kwp_day'],
      ENERGY_SITES.map((s) => [s.id, s.tenantId, pfId(s), s.name, s.segment, s.parish, s.lat, s.lng, s.dcKwp, s.commissionedOn, s.refYieldPerDay]));
    await insertMany(q, 'energy_devices', ['id', 'tenant_id', 'energy_site_id', 'kind', 'manufacturer', 'model', 'serial', 'rated_kw', 'capacity_kwh', 'dc_kwp', 'adapter'],
      ENERGY_SITES.flatMap((s) => s.devices.map((d) => [d.id, s.tenantId, s.id, d.kind, d.manufacturer, d.model, d.serial, d.ratedKw ?? null, d.capacityKwh ?? null, d.dcKwp ?? null, d.adapter])));
    const adapters = ENERGY_SITES.flatMap((s) => [...new Set(s.devices.map((d) => d.adapter).filter((a) => a !== 'none'))].map((a) => [s, a] as const));
    await insertMany(q, 'integration_connections', ['id', 'tenant_id', 'adapter', 'scope_ref', 'status'],
      adapters.map(([s, a], i) => [`int_${i + 1}`, s.tenantId, a, `SIM-${s.id}`, 'simulated']));

    const intervals = ENERGY_SITES.flatMap((s) => generateIntervals(s, { days: energyDays, end: now }));
    await insertMany(q, 'energy_intervals',
      ['tenant_id', 'energy_site_id', 'interval_start', 'generation_kwh', 'consumption_kwh', 'grid_import_kwh', 'grid_export_kwh', 'battery_charge_kwh', 'battery_discharge_kwh', 'battery_soc_pct', 'poa_irradiation_kwh_m2', 'source', 'quality', 'provider'],
      intervals.map((r) => [r.tenant_id, r.energy_site_id, r.interval_start, r.generation_kwh, r.consumption_kwh, r.grid_import_kwh, r.grid_export_kwh, r.battery_charge_kwh, r.battery_discharge_kwh, r.battery_soc_pct, r.poa_irradiation_kwh_m2, 'measured', r.quality, r.provider]), 300);

    const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
    const trip = SYNTHETIC_SCENARIOS.harbourInverterTrip;
    await insertMany(q, 'alarms', ['id', 'tenant_id', 'energy_site_id', 'device_id', 'vendor_code', 'severity', 'message', 'source', 'raised_at', 'cleared_at'], [
      ['alm_1', 'ten_harbour', 'esite_harbour_cold', 'edev_harbour_inv3', 'SIM-2032', 'major', 'Inverter offline — grid over-voltage trip (simulated)', 'reported', ago(trip.fromDaysAgo), ago(trip.toDaysAgo)],
      ['alm_2', 'ten_reap', 'esite_res_morne', 'edev_res_inv', 'SIM-COMMS', 'minor', 'Monitoring gateway offline for 6 h (simulated)', 'calculated', ago(3), ago(2.7)],
      ['alm_3', 'ten_coral', 'esite_coral_resort', 'edev_coral_inv1', 'SIM-STR4', 'minor', 'String 4 current 18% below peers — possible soiling/shading (simulated)', 'calculated', ago(2), null],
    ]);
    await insertMany(q, 'work_orders', ['id', 'tenant_id', 'energy_site_id', 'alarm_id', 'kind', 'title', 'state', 'assignee_user_id', 'due_on', 'created_by'], [
      ['wo_1', 'ten_harbour', 'esite_harbour_cold', 'alm_1', 'corrective', 'Investigate SG50CX over-voltage trips; check utility voltage logs', 'done', 'usr_tech', ago(9).slice(0, 10), 'usr_energymgr'],
      ['wo_2', 'ten_coral', 'esite_coral_resort', 'alm_3', 'thermal_drone', 'Thermal drone inspection — array block B (string 4)', 'scheduled', null, ago(-5).slice(0, 10), 'usr_energymgr'],
      ['wo_3', 'ten_harbour', 'esite_harbour_cold', null, 'preventive', 'Quarterly module cleaning and torque check', 'open', 'usr_tech', ago(-14).slice(0, 10), 'usr_energymgr'],
    ]);

    // ── Charging network ────────────────────────────────────────────────
    const energyBySite = new Map(ENERGY_SITES.filter((e) => e.chargingSiteId).map((e) => [e.chargingSiteId!, e]));
    await insertMany(q, 'sites', ['id', 'tenant_id', 'host_tenant_id', 'network', 'name', 'address', 'parish', 'lat', 'lng', 'access', 'lifecycle', 'hours', 'amenities', 'why', 'access_note', 'energy_site_id', 'data_source'],
      CHARGING_SITES.map((s) => {
        const e = energyBySite.get(s.id);
        return [s.id, NETWORK_TENANT[s.network], e?.tenantId ?? null, s.network, s.name, s.address, s.parish, s.lat, s.lng, s.access, s.status, s.hours, s.amenities, s.why ?? null, s.accessNote ?? null, e?.id ?? null, 'reported'];
      }));
    await insertMany(q, 'chargers', ['id', 'tenant_id', 'site_id', 'ocpp_id', 'protocol', 'adapter', 'vendor', 'model', 'last_seen_at'],
      CHARGING_SITES.map((s) => {
        const allOffline = s.connectors.every((c) => c.state === 'offline' || c.state === 'planned');
        return [`chg_${s.id.replace(/-/g, '_')}`, NETWORK_TENANT[s.network], s.id, `GND-${s.network.toUpperCase()}-${OCPP_ABBR(s.id)}-01`, 'sim', 'sim.ocpp16', 'Simulated', s.connectors.some((c) => c.mode === 'DC') ? 'Sim DC 60' : 'Sim AC 22',
          s.status === 'planned' ? null : allOffline ? ago(0.3) : now.toISOString()];
      }));
    await insertMany(q, 'connectors', ['charger_id', 'connector_no', 'tenant_id', 'standard', 'power_kw', 'mode', 'status', 'status_observed_at', 'note'],
      CHARGING_SITES.flatMap((s) => s.connectors.map((c, i) => [`chg_${s.id.replace(/-/g, '_')}`, i + 1, NETWORK_TENANT[s.network], c.type, c.kw, c.mode, c.state,
        s.status === 'planned' ? null : now.toISOString(), c.note ?? null])));

    const tariffs = CHARGING_SITES.map((s) => tariffFromDecimal(`trf_${s.id.replace(/-/g, '_')}_v1`, s.price ?? 0, s.idle, { effectiveFrom: '2026-01-01T00:00:00Z' }));
    await insertMany(q, 'tariff_versions', ['id', 'tenant_id', 'site_id', 'currency', 'energy_price_minor_per_kwh', 'idle_fee_minor_per_min', 'idle_grace_min', 'session_fee_minor', 'tax_rate', 'effective_from'],
      tariffs.map((t, i) => [t.id, NETWORK_TENANT[CHARGING_SITES[i]!.network], CHARGING_SITES[i]!.id, t.currency, t.energyPriceMinorPerKwh, t.idleFeeMinorPerMin, t.idleGraceMin, t.sessionFeeMinor, t.taxRate, t.effectiveFrom]));

    // ── Vehicles, consent, wallet ───────────────────────────────────────
    await insertMany(q, 'vehicles', ['id', 'tenant_id', 'owner_user_id', 'make', 'model', 'plate', 'battery_kwh', 'inlet', 'km_per_kwh', 'depot', 'telematics'],
      VEHICLES.map((v) => [v.id, v.tenantId, v.ownerUserId, v.make, v.model, v.plate, v.batteryKwh, v.inlet, v.kmPerKwh, v.depot ?? null, v.telematics]));
    await insertMany(q, 'vehicle_assignments', ['vehicle_id', 'user_id', 'tenant_id'], FLEET_ASSIGNMENTS.map((a) => [a.vehicleId, a.userId, 'ten_gog']));
    await insertMany(q, 'consents', ['id', 'tenant_id', 'subject_user_id', 'vehicle_id', 'purpose', 'provider', 'scopes', 'notice_version', 'granted_at'], [
      ['cns_kona', 'ten_public', 'usr_driver', 'veh_kona', 'vehicle_telemetry', 'sim.oem', ['soc', 'range', 'charge_state'], 'privacy-notice-2026-11', ago(20)],
    ]);
    await insertMany(q, 'vehicle_telemetry', ['tenant_id', 'vehicle_id', 'consent_id', 'observed_at', 'soc_pct', 'range_km', 'charging', 'provider'], [
      ['ten_public', 'veh_kona', 'cns_kona', new Date(now.getTime() - 2 * 60_000).toISOString(), 42, 158, false, 'sim.oem'],
    ]);
    await insertMany(q, 'wallets', ['user_id', 'tenant_id', 'currency', 'balance_minor'], [['usr_driver', 'ten_public', 'XCD', 18_640], ['usr_fleetdriver', 'ten_public', 'XCD', 0]]);
    await insertMany(q, 'ledger_entries', ['tenant_id', 'user_id', 'kind', 'amount_minor', 'currency'], [['ten_public', 'usr_driver', 'topup', 18_640, 'XCD']]);

    // ── Historical sessions (priced from tariffs — never hard-coded totals) ─
    const live = CHARGING_SITES.filter((s) => s.status === 'live' && s.price != null);
    const rnd = (() => { let x = 42; return () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648); })();
    const sessions: unknown[][] = [];
    const payments: unknown[][] = [];
    const fleet = VEHICLES.filter((v) => v.tenantId === 'ten_gog');
    for (let i = 0; i < 420; i++) {
      const site = live[Math.floor(rnd() * live.length)]!;
      const t = tariffs[CHARGING_SITES.indexOf(site)]!;
      const isFleet = rnd() < 0.35;
      const veh = isFleet ? fleet[Math.floor(rnd() * fleet.length)]! : rnd() < 0.08 ? VEHICLES[0]! : null;
      const wh = Math.round((8 + rnd() * 38) * 1000);
      const start = Math.round(rnd() * 5_000_000_000);
      const startedAt = new Date(now.getTime() - (1 + rnd() * 58) * 86_400_000);
      const endedAt = new Date(startedAt.getTime() + (20 + rnd() * 70) * 60_000);
      const p = priceSession(t, start, start + wh, Math.floor(rnd() * 14));
      const id = `ses_h${String(i).padStart(4, '0')}`;
      const userId = veh?.id === 'veh_kona' ? 'usr_driver' : null;
      sessions.push([id, NETWORK_TENANT[site.network], isFleet ? 'ten_gog' : 'ten_public', userId, veh?.id ?? null, site.id, `chg_${site.id.replace(/-/g, '_')}`, 1, 'completed', t.id,
        isFleet ? 'fleet_account' : 'wallet', start, start + wh, startedAt.toISOString(), startedAt.toISOString(), endedAt.toISOString(), p.gross.amountMinor, p.net.amountMinor, p.tax.amountMinor, 'XCD', true]);
      payments.push([`pay_h${String(i).padStart(4, '0')}`, NETWORK_TENANT[site.network], id, userId, 'pay.sandbox', `SBX-${i}`, p.gross.amountMinor, 'XCD', 'captured', endedAt.toISOString()]);
    }
    await insertMany(q, 'charging_sessions', ['id', 'tenant_id', 'driver_tenant_id', 'user_id', 'vehicle_id', 'site_id', 'charger_id', 'connector_no', 'state', 'tariff_version_id', 'payment_method',
      'meter_start_wh', 'meter_stop_wh', 'requested_at', 'started_at', 'ended_at', 'gross_minor', 'net_minor', 'tax_minor', 'currency', 'simulated'], sessions, 200);
    await insertMany(q, 'payments', ['id', 'tenant_id', 'session_id', 'user_id', 'provider', 'provider_ref', 'amount_minor', 'currency', 'status', 'created_at'], payments, 300);

    await insertMany(q, 'support_cases', ['id', 'tenant_id', 'reporter_user_id', 'category', 'site_id', 'description', 'state'], [
      ['sup_1', 'ten_reap', 'usr_driver', 'charger_fault', 'reap-grand-anse', 'CHAdeMO connector locked after session (synthetic case).', 'in_progress'],
    ]);
  });
  return { energyIntervals: (await db.query<{ n: number }>('SELECT count(*)::int AS n FROM energy_intervals')).rows[0]!.n };
}
