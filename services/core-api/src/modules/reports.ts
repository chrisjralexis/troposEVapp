import type { Hono } from 'hono';
import { z } from 'zod';
import { avoidedTransportKg, CURRENCY_MINOR_DIGITS, emissionFactor, fromMinor, MIN_AGGREGATE_GROUP, money, type CurrencyCode, type Money } from '@tropos/shared';
import type { Deps, Env } from './common';
import { audit, num, queryParams, requireAuth } from './common';
import { ctxFor, hasPerm } from '../auth/principal';
import { ApiError } from '../http/errors';

type Row = Record<string, unknown>;
const Q = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional() });
// Displaced ICE assumptions (from the Operations prototype; VERIFY with ministry before publication).
const ICE_L_PER_100KM = 8.1;
const FLEET_KM_PER_KWH = 6.1;

/** Money for one site row. The currency comes from the sessions themselves, else the site's territory.
 *  Rows mixing currencies are never summed into one figure: the amounts are null and `mixedCurrency` is set. */
export function siteMoney<K extends string>(r: Row, keys: K[]): { currency: CurrencyCode | null; mixedCurrency: boolean } & Record<K, Money | null> {
  const mixed = num(r.ncur) > 1;
  const cur = ((r.cur ?? r.tcur) as CurrencyCode | null) ?? null;
  const out = { currency: mixed ? null : cur, mixedCurrency: mixed } as { currency: CurrencyCode | null; mixedCurrency: boolean } & Record<K, Money | null>;
  for (const k of keys) (out as Record<K, Money | null>)[k] = mixed || !cur ? null : money(num(r[k]), cur);
  return out;
}

export function registerReports(app: Hono<Env>, deps: Deps) {
  const period = (q: { from?: string; to?: string }) => {
    const to = q.to ? new Date(`${q.to}T00:00:00Z`) : deps.now();
    const from = q.from ? new Date(`${q.from}T00:00:00Z`) : new Date(to.getTime() - 60 * 86_400_000);
    if (!(from < to)) throw new ApiError('bad_request', 'from must be before to');
    return { from, to };
  };

  /**
   * National / utility intelligence. Cross-tenant AGGREGATES ONLY:
   *  - no user, vehicle, plate or session identifiers are ever returned
   *  - groups with fewer than MIN_AGGREGATE_GROUP sessions are suppressed
   */
  app.get('/v1/reports/national', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'reports.aggregate')) throw new ApiError('forbidden', 'reports.aggregate required');
    const { from, to } = period(queryParams(c, Q));
    const args = [from.toISOString(), to.toISOString()];
    const r = await deps.db.sys(async (q) => ({
      totals: (await q.query<Row>(`SELECT count(*) n, sum(meter_stop_wh - meter_start_wh)/1000.0 kwh FROM charging_sessions WHERE state='completed' AND ended_at >= $1 AND ended_at < $2`, args)).rows[0]!,
      parish: (await q.query<Row>(`SELECT s.parish, count(*) n, sum(cs.meter_stop_wh - cs.meter_start_wh)/1000.0 kwh FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id
        WHERE cs.state='completed' AND cs.ended_at >= $1 AND cs.ended_at < $2 GROUP BY 1 ORDER BY 1`, args)).rows,
      network: (await q.query<Row>(`SELECT s.network, count(*) n, sum(cs.meter_stop_wh - cs.meter_start_wh)/1000.0 kwh FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id
        WHERE cs.state='completed' AND cs.ended_at >= $1 AND cs.ended_at < $2 GROUP BY 1 ORDER BY 1`, args)).rows,
      hourly: (await q.query<Row>(`SELECT extract(hour FROM started_at AT TIME ZONE 'America/Grenada')::int h, count(*) n, sum(meter_stop_wh - meter_start_wh)/1000.0 kwh
        FROM charging_sessions WHERE state='completed' AND ended_at >= $1 AND ended_at < $2 GROUP BY 1 ORDER BY 1`, args)).rows,
      infra: (await q.query<Row>(`SELECT count(DISTINCT s.id) FILTER (WHERE s.lifecycle='live') live_sites, count(DISTINCT s.id) FILTER (WHERE s.lifecycle='planned') planned_sites,
        count(k.*) FILTER (WHERE s.lifecycle='live') connectors, count(k.*) FILTER (WHERE s.lifecycle='live' AND k.mode='DC') dc_connectors,
        sum(k.power_kw) FILTER (WHERE s.lifecycle='live') installed_kw
        FROM sites s LEFT JOIN chargers c ON c.site_id=s.id LEFT JOIN connectors k ON k.charger_id=c.id`)).rows[0]!,
      vehicles: (await q.query<Row>(`SELECT count(*) n FROM vehicles`)).rows[0]!,
      solarGen: (await q.query<Row>(`SELECT coalesce(sum(generation_kwh),0) kwh, count(DISTINCT energy_site_id) n FROM energy_intervals WHERE interval_start >= $1 AND interval_start < $2`, args)).rows[0]!,
    }));
    await deps.db.sys((q) => audit(q, c, { tenantId: p.memberships[0]?.tenantId ?? null, action: 'report.national.generated', category: 'data_access', detail: { from: from.toISOString(), to: to.toISOString() } }));
    const factor = emissionFactor();
    const days = (to.getTime() - from.getTime()) / 86_400_000;
    const suppress = (rows: Row[], key: string) => rows.map((x) => num(x.n) < MIN_AGGREGATE_GROUP
      ? { [key]: x[key], sessions: null, energyKwh: null, suppressed: true }
      : { [key]: x[key], sessions: num(x.n), energyKwh: Math.round(num(x.kwh) * 10) / 10, suppressed: false });
    const kwh = num(r.totals.kwh);
    return c.json({
      period: { from: from.toISOString(), to: to.toISOString() },
      disclosure: { minGroupSize: MIN_AGGREGATE_GROUP, personalData: 'none', scope: 'Tropos-connected chargers only — not a census of all chargers in Grenada' },
      infrastructure: { liveSites: num(r.infra.live_sites), plannedSites: num(r.infra.planned_sites), connectors: num(r.infra.connectors), dcConnectors: num(r.infra.dc_connectors), installedKw: num(r.infra.installed_kw), source: 'reported' },
      utilisation: { sessions: num(r.totals.n), energyKwh: Math.round(kwh * 10) / 10, source: 'measured', simulated: true },
      byParish: suppress(r.parish, 'parish'),
      byNetwork: suppress(r.network, 'network'),
      loadProfile: {
        source: 'calculated', methodology: 'session energy attributed to local start hour, averaged per day (upper-bound proxy for peak demand)',
        hours: r.hourly.map((h) => ({ hour: num(h.h), avgKw: Math.round((num(h.kwh) / days) * 10) / 10, suppressed: num(h.n) < MIN_AGGREGATE_GROUP })),
      },
      emissions: {
        avoidedKgCo2: Math.round(avoidedTransportKg(kwh, FLEET_KM_PER_KWH, ICE_L_PER_100KM, factor)), source: 'estimated', emissionFactorId: factor.id, factorStatus: factor.status,
        assumptions: { kmPerKwh: FLEET_KM_PER_KWH, iceLitresPer100km: ICE_L_PER_100KM, gridKgCo2PerKwh: factor.gridKgCo2PerKwh },
      },
      adoption: { tropoRegisteredEvs: num(r.vehicles.n), source: 'reported', note: 'Vehicles registered on Tropos — not the national vehicle registry' },
      renewables: num(r.solarGen.n) < MIN_AGGREGATE_GROUP && num(r.solarGen.n) > 0
        ? { suppressed: true, note: `Fewer than ${MIN_AGGREGATE_GROUP} monitored sites — figures withheld to protect individual clients` }
        : { suppressed: false, monitoredSites: num(r.solarGen.n), generationKwh: Math.round(num(r.solarGen.kwh)), avoidedKgCo2: Math.round(num(r.solarGen.kwh) * factor.gridKgCo2PerKwh), source: 'measured', emissionSource: 'estimated',
            note: 'Tropos-monitored installations only (synthetic in this sandbox)' },
    });
  });

  app.get('/v1/reports/operator', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'reports.tenant')) throw new ApiError('forbidden', 'reports.tenant required');
    const { from, to } = period(queryParams(c, Q));
    const rows = (await deps.db.tx(ctxFor(p, 'reports.tenant'), (q) => q.query<Row>(`SELECT cs.site_id, s.name, count(*) n, sum(cs.meter_stop_wh - cs.meter_start_wh)/1000.0 kwh,
        sum(cs.gross_minor) gross, sum(cs.net_minor) net, sum(cs.tax_minor) tax,
        min(cs.currency) cur, count(DISTINCT cs.currency) ncur, (SELECT t.currency FROM territories t WHERE t.code=s.territory) tcur,
        sum(extract(epoch FROM cs.ended_at - cs.started_at))/3600.0 hours,
        (SELECT count(*) FROM chargers c JOIN connectors k ON k.charger_id=c.id WHERE c.site_id=cs.site_id) connectors
      FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id
      WHERE cs.state='completed' AND cs.ended_at >= $1 AND cs.ended_at < $2 AND (tropos_visible(cs.tenant_id) OR tropos_visible(s.host_tenant_id))
      GROUP BY 1,2,s.territory ORDER BY 1`, [from.toISOString(), to.toISOString()]))).rows;
    const hours = (to.getTime() - from.getTime()) / 3_600_000;
    return c.json({
      period: { from: from.toISOString(), to: to.toISOString() },
      sites: rows.map((x) => ({ siteId: x.site_id, name: x.name, sessions: num(x.n), energyKwh: Math.round(num(x.kwh) * 10) / 10,
        ...siteMoney(x, ['gross', 'net', 'tax']),
        utilisation: num(x.connectors) ? Math.round((num(x.hours) / (num(x.connectors) * hours)) * 1000) / 1000 : null })),
      methodology: 'Revenue from priced, completed sessions (tropos.pricing.v1); utilisation = charging hours / (connectors × period hours).',
    });
  });
}

/** Host statement: revenue at hosted sites and the host's share under the site agreement. */
export function registerHostReports(app: Hono<Env>, deps: Deps) {
  const Q2 = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional(), format: z.enum(['json', 'csv']).default('json') });
  app.get('/v1/reports/host-statement', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'reports.tenant')) throw new ApiError('forbidden', 'reports.tenant required');
    const rq = queryParams(c, Q2);
    const to = rq.to ? new Date(`${rq.to}T00:00:00Z`) : deps.now();
    const from = rq.from ? new Date(`${rq.from}T00:00:00Z`) : new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), 1));
    // Site owners see their own hosted sites; platform staff only with an approved support grant (reports.tenant).
    const hostTenants = [...new Set([...p.memberships.filter((m) => m.role === 'site_owner').map((m) => m.tenantId), ...(p.grants ?? []).filter((g) => g.permissions.includes('reports.tenant')).map((g) => g.tenantId)])];
    if (!hostTenants.length) throw new ApiError('forbidden', 'site owners only');
    const rows = (await deps.db.sys((q) => q.query<Row>(
      `SELECT s.id, s.name, a.host_share_bps, a.agreement_ref, count(cs.id) n, coalesce(sum(cs.meter_stop_wh - cs.meter_start_wh),0) wh,
         coalesce(sum(cs.gross_minor),0) gross, coalesce(sum(cs.net_minor),0) net, coalesce(sum(cs.tax_minor),0) tax,
         coalesce(sum(extract(epoch FROM cs.ended_at - cs.started_at)),0) secs,
         min(cs.currency) cur, count(DISTINCT cs.currency) ncur, (SELECT t.currency FROM territories t WHERE t.code=s.territory) tcur,
         (SELECT count(*) FROM chargers c JOIN connectors k ON k.charger_id=c.id WHERE c.site_id=s.id) conns
       FROM sites s JOIN site_agreements a ON a.site_id=s.id
       LEFT JOIN charging_sessions cs ON cs.site_id=s.id AND cs.state='completed' AND cs.ended_at >= $1 AND cs.ended_at < $2
       WHERE a.host_tenant_id = ANY($3) AND $4 GROUP BY s.id, s.name, s.territory, a.host_share_bps, a.agreement_ref ORDER BY s.id`,
      [from.toISOString(), to.toISOString(), hostTenants, true]))).rows;
    const hours = (to.getTime() - from.getTime()) / 3_600_000;
    const sites = rows.map((r) => {
      const net = num(r.net);
      const share = Math.round((net * num(r.host_share_bps)) / 10_000); // share of NET (ex-VAT) revenue
      // Small counts could reveal one driver's charging pattern: suppress operational detail below the threshold.
      // Amounts owed to the host stay visible — they are the host's contractual entitlement.
      const k = deps.cfg.HOST_REPORT_MIN_SESSIONS;
      const suppressed = num(r.n) > 0 && num(r.n) < k;
      return { siteId: r.id, name: r.name, agreementRef: r.agreement_ref, hostSharePct: num(r.host_share_bps) / 100,
        sessions: suppressed ? null : num(r.n), energyKwh: suppressed ? null : Math.round(num(r.wh) / 100) / 10, suppressed, suppressionThreshold: k,
        ...siteMoney({ ...r, hostShare: share }, ['gross', 'net', 'tax', 'hostShare']),
        utilisation: suppressed ? null : num(r.conns) ? Math.round((num(r.secs) / 3600 / (num(r.conns) * hours)) * 1000) / 1000 : null };
    });
    await deps.db.sys((q) => audit(q, c, { tenantId: hostTenants[0] ?? null, action: `report.host_statement.${rq.format}`, category: 'data_access' }));
    const body0 = { period: { from: from.toISOString(), to: to.toISOString() }, sites,
      methodology: 'Host share = agreed percentage × net (ex-VAT) charging revenue at the hosted site. Net + VAT = gross per row. Statement, not a tax invoice.' };
    if (rq.format === 'csv') {
      // Amounts in the site's own currency (column `currency`); a row mixing currencies says so instead of summing.
      const amt = (m: unknown, mixed: unknown) => (m ? fromMinor(m as Money).toFixed(CURRENCY_MINOR_DIGITS[(m as Money).currency]) : mixed ? 'mixed currency' : '');
      const head = ['site_id', 'site', 'agreement', 'sessions', 'energy_kwh', 'currency', 'gross', 'net', 'vat', 'host_share_pct', 'host_share'];
      const csv = [head, ...sites.map((s) => [s.siteId, s.name, s.agreementRef, s.sessions ?? `<${s.suppressionThreshold}`, s.energyKwh ?? 'suppressed', s.currency ?? '', amt(s.gross, s.mixedCurrency), amt(s.net, s.mixedCurrency), amt(s.tax, s.mixedCurrency), s.hostSharePct, amt(s.hostShare, s.mixedCurrency)])]
        .map((l) => l.map((v) => { const t = String(v); return /[",\n]/.test(t) || /^[=+\-@]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; }).join(',')).join('\r\n');
      return c.body('\ufeff' + csv + '\r\n', 200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="host-statement-${from.toISOString().slice(0, 10)}.csv"` });
    }
    return c.json(body0);
  });
}
