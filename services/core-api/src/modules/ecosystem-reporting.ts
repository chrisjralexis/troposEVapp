// Cross-product reporting (Phase C.5.5): consenting organisations' Operations and Energy aggregates offered to a
// jurisdiction's institutions. Contract and threat model: docs/75-cross-product-reporting.md.
//
//  • Disabled unless CROSS_PRODUCT_REPORTING=on (default off; production refuses on). Disabled → 503 capability_disabled.
//  • Consent: per organisation, indicator and jurisdiction, granted and revoked only by that organisation's
//    administrator (org_admin). Platform administrators cannot consent for an organisation. Revocation withdraws open
//    contributions that relied on it.
//  • Authority: only a Transition contributor of the jurisdiction prepares a contribution, for their own agency. Review
//    and acceptance follow the Transition rules (different people; nobody decides on their own preparation). Nothing is
//    ever published by Tropos; "accepted" is the institution's decision to use it as an input.
//  • What leaves this module: aggregates by period with small-count (records and organisations) and secondary
//    suppression, a coverage statement and provenance. Never organisation names or ids, sites, sessions, drivers,
//    vehicles, customers or money. The tables have no grant to the application role (migration 0046).
import type { Hono } from 'hono';
import { z } from 'zod';
import { CONTRIBUTION_INDICATORS, CONTRIBUTION_METHOD_VERSION, CONTRIBUTION_MIN_ORGANISATIONS, CONTRIBUTION_MIN_RECORDS, CONTRIBUTION_RULES, contributionIndicator, localPeriod,
  PERIOD_RE, type ContributionIndicator } from '@tropos/shared';
import type { Deps, Env } from './common';
import { audit, body, iso, newId, num, requireAuth } from './common';
import { ApiError, notFound } from '../http/errors';
import type { Principal } from '../auth/principal';
import type { Queryable } from '../db/db';
import { CapabilityDisabledError } from '../integrations/disabled';
import { suppressGroups } from '../services/aggregate';

type Row = Record<string, unknown>;
type TrRole = 'viewer' | 'contributor' | 'reviewer' | 'publisher';
const CODE = z.string().regex(/^[A-Z]{2}$/);
const PERIOD = z.string().regex(PERIOD_RE, 'period must be YYYY or YYYY-MM');
const INDICATOR = z.string().refine((x) => !!contributionIndicator(x), 'unknown indicator');

export interface ContributionCell { period: string; value: number | null; records: number | null; status: 'published' | 'suppressed' | 'no_data' }
export interface ContributionResult {
  indicator: Omit<ContributionIndicator, 'record'> & { record: string };
  jurisdiction: string; period: string; timezone: string;
  status: 'published' | 'partly_suppressed' | 'suppressed' | 'no_data' | 'no_consent';
  total: { value: number | null; records: number | null; status: 'published' | 'suppressed' | 'no_data' };
  cells: ContributionCell[];
  coverage: { level: 'all_tropos_organisations' | 'partial' | 'none'; consentingOrganisationsWithData: number; troposOrganisationsWithData: number; note: string };
  quality: { excludedRecords: number; note: string };
  suppression: { minRecords: number; minOrganisations: number; secondary: boolean; suppressedCells: number };
  synthetic: boolean;
  provenance: { products: string[]; methodVersion: string; generatedAt: string; basis: string };
}

/** Aggregate one indicator for one jurisdiction and period from the consenting organisations. Pure SQL aggregates
 *  grouped by month and organisation; only counts and sums leave this function, never row identifiers. */
export async function computeContribution(q: Queryable, o: { code: string; indicator: ContributionIndicator; period: string; demonstration: boolean; consenting: string[]; now: Date }): Promise<ContributionResult> {
  const tz = String((await q.query<Row>('SELECT timezone FROM territories WHERE code=$1', [o.code])).rows[0]?.timezone ?? 'UTC');
  const p = localPeriod(o.period, tz);
  if (!p || (p.kind !== 'year' && p.kind !== 'month')) throw new ApiError('bad_request', 'period must be YYYY or YYYY-MM');
  const args = [p.from, p.to, o.code, tz, o.demonstration];
  // Rows: month × organisation, with the record count used for suppression and the excluded (poor quality) count.
  const rows = o.indicator.product === 'operations'
    ? (await q.query<Row>(`SELECT to_char(cs.ended_at AT TIME ZONE $4, 'YYYY-MM') m, s.tenant_id t,
          count(*) FILTER (WHERE cs.meter_stop_wh IS NOT NULL AND cs.meter_start_wh IS NOT NULL) n,
          sum(cs.meter_stop_wh - cs.meter_start_wh) FILTER (WHERE cs.meter_stop_wh IS NOT NULL AND cs.meter_start_wh IS NOT NULL) / 1e6 mwh,
          count(*) FILTER (WHERE cs.meter_stop_wh IS NULL OR cs.meter_start_wh IS NULL) bad
        FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id
        WHERE cs.state='completed' AND cs.ended_at >= $1 AND cs.ended_at < $2 AND s.territory=$3 AND cs.simulated = $5
        GROUP BY 1, 2`, args)).rows
    // Energy: a site is synthetic for the period if any of its intervals is simulated (a mixed site is never counted as
    // real). Missing and suspect intervals of the counted sites are excluded from the sum and counted.
    : (await q.query<Row>(`WITH site AS (SELECT e.id, e.tenant_id, bool_or(i.quality = 'simulated') sim FROM energy_intervals i JOIN energy_sites e ON e.id=i.energy_site_id
          WHERE i.interval_start >= $1 AND i.interval_start < $2 AND e.territory=$3 GROUP BY 1, 2)
        SELECT to_char(i.interval_start AT TIME ZONE $4, 'YYYY-MM') m, s.tenant_id t,
          count(DISTINCT s.id) FILTER (WHERE i.quality NOT IN ('missing','suspect') AND i.generation_kwh IS NOT NULL) n,
          sum(i.generation_kwh) FILTER (WHERE i.quality NOT IN ('missing','suspect')) / 1000.0 mwh,
          count(*) FILTER (WHERE i.quality IN ('missing','suspect') OR i.generation_kwh IS NULL) bad
        FROM energy_intervals i JOIN site s ON s.id=i.energy_site_id
        WHERE i.interval_start >= $1 AND i.interval_start < $2 AND s.sim = $5
        GROUP BY 1, 2`, args)).rows;
  const all = rows.map((r) => ({ m: String(r.m), t: String(r.t), n: num(r.n), mwh: num(r.mwh), bad: num(r.bad) }));
  const mine = all.filter((r) => o.consenting.includes(r.t) && r.n > 0);
  const orgsAll = new Set(all.filter((r) => r.n > 0).map((r) => r.t)), orgsMine = new Set(mine.map((r) => r.t));
  const value = (rs: typeof mine) => (o.indicator.unit === 'sessions' ? rs.reduce((s, r) => s + r.n, 0) : Math.round(rs.reduce((s, r) => s + r.mwh, 0) * 1000) / 1000);
  const months = p.kind === 'month' ? [o.period] : Array.from({ length: 12 }, (_, i) => `${o.period}-${String(i + 1).padStart(2, '0')}`);
  // Records for sessions add up across organisations; sites too (a site belongs to one organisation).
  const groups = months.map((m) => { const rs = mine.filter((r) => r.m === m); return { m, rs, n: rs.reduce((s, r) => s + r.n, 0), orgs: new Set(rs.map((r) => r.t)).size }; });
  const small = (g: { n: number; orgs: number }) => g.n > 0 && (g.n < CONTRIBUTION_MIN_RECORDS || g.orgs < CONTRIBUTION_MIN_ORGANISATIONS);
  const totalN = groups.reduce((s, g) => s + g.n, 0);
  const totalSmall = small({ n: totalN, orgs: orgsMine.size });
  const sup = suppressGroups(groups, CONTRIBUTION_MIN_RECORDS, small);
  const cells: ContributionCell[] = sup.map((g) => g.n === 0 ? { period: g.m, value: null, records: null, status: 'no_data' as const }
    : g.suppressed || totalSmall ? { period: g.m, value: null, records: null, status: 'suppressed' as const }
    : { period: g.m, value: value(g.rs), records: g.n, status: 'published' as const });
  const total = totalN === 0 ? { value: null, records: null, status: 'no_data' as const } : totalSmall ? { value: null, records: null, status: 'suppressed' as const } : { value: value(mine), records: totalN, status: 'published' as const };
  const suppressedCells = cells.filter((c) => c.status === 'suppressed').length;
  const status = o.consenting.length === 0 ? 'no_consent' as const : totalN === 0 ? 'no_data' as const : totalSmall ? 'suppressed' as const : suppressedCells ? 'partly_suppressed' as const : 'published' as const;
  const { record, ...ind } = o.indicator;
  return {
    indicator: { ...ind, record: record === 'session' ? 'charging session' : 'monitored site' },
    jurisdiction: o.code, period: o.period, timezone: tz, status, total, cells,
    coverage: {
      level: orgsMine.size === 0 ? 'none' : orgsMine.size === orgsAll.size ? 'all_tropos_organisations' : 'partial',
      consentingOrganisationsWithData: orgsMine.size, troposOrganisationsWithData: orgsAll.size,
      note: 'Coverage is relative to organisations on Tropos only. Tropos does not know the jurisdiction\'s total, so nothing here is scaled up or presented as national.',
    },
    quality: { excludedRecords: all.filter((r) => o.consenting.includes(r.t)).reduce((s, r) => s + r.bad, 0),
      note: o.indicator.product === 'operations' ? 'Sessions without both meter readings are excluded and counted, never estimated.' : 'Missing and suspect intervals are excluded and counted, never filled.' },
    suppression: { minRecords: CONTRIBUTION_MIN_RECORDS, minOrganisations: CONTRIBUTION_MIN_ORGANISATIONS, secondary: true, suppressedCells },
    synthetic: o.demonstration,
    provenance: { products: [o.indicator.product === 'operations' ? 'Tropos Operations (charging sessions)' : 'Tropos Energy (monitoring intervals)'], methodVersion: CONTRIBUTION_METHOD_VERSION, generatedAt: o.now.toISOString(),
      basis: o.demonstration ? 'SYNTHETIC demonstration records only (demonstration jurisdiction).' : 'Recorded data of consenting organisations; synthetic records are always excluded.' },
  };
}

export function registerEcosystemReporting(app: Hono<Env>, deps: Deps) {
  const enabled = () => { if (deps.cfg.CROSS_PRODUCT_REPORTING !== 'on') throw new CapabilityDisabledError('cross_product_reporting'); };
  const isOrgAdmin = (p: Principal, tenantId: string) => p.memberships.some((m) => m.tenantId === tenantId && m.role === 'org_admin');
  async function rolesIn(p: Principal, code: string): Promise<Set<TrRole>> {
    // RLS: a person reads only their own membership rows. Non-members get 404 (no existence leak).
    const rows = (await deps.db.tx({ tenantIds: [], userId: p.userId }, (q) => q.query<Row>('SELECT role, agency_id FROM transition_members WHERE user_id=$1 AND jurisdiction=$2', [p.userId, code]))).rows;
    if (!rows.length) throw notFound('jurisdiction');
    return new Set(rows.map((r) => r.role as TrRole));
  }
  const staff = (roles: Set<TrRole>) => { if (!['contributor', 'reviewer', 'publisher'].some((r) => roles.has(r as TrRole))) throw new ApiError('forbidden', 'contributions are visible to contributors, reviewers and publishers of this jurisdiction'); };
  const dto = (r: Row) => ({ id: r.id, jurisdiction: r.jurisdiction, agencyId: r.agency_id, indicator: r.indicator, period: r.period_label, version: num(r.version), state: r.state, synthetic: !!r.synthetic,
    submittedAt: iso(r.created_at), updatedAt: iso(r.updated_at), publishedByTropos: false });
  const activeConsents = (q: Queryable, code: string, indicator: string) =>
    q.query<Row>(`SELECT c.id, c.tenant_id FROM ecosystem_consents c JOIN tenants t ON t.id=c.tenant_id WHERE c.jurisdiction=$1 AND c.indicator=$2 AND c.revoked_at IS NULL AND t.territory=$1`, [code, indicator]);

  // ── Commercial side: consent ──
  const ConsentIn = z.object({ tenantId: z.string().regex(/^ten_[a-z0-9_]+$/), jurisdiction: CODE, indicator: INDICATOR });
  app.get('/v1/ecosystem/consents', async (c) => {
    enabled();
    const p = requireAuth(c);
    const tenantId = c.req.query('tenantId') ?? '';
    if (!isOrgAdmin(p, tenantId)) throw new ApiError('forbidden', 'only the organisation\'s administrator manages its reporting consent');
    const r = await deps.db.sys(async (q) => ({
      consents: (await q.query<Row>('SELECT id, jurisdiction, indicator, granted_at, revoked_at FROM ecosystem_consents WHERE tenant_id=$1 ORDER BY id', [tenantId])).rows,
      used: (await q.query<Row>(`SELECT k.id, k.jurisdiction, k.indicator, k.period_label, k.state, k.created_at FROM ecosystem_contributions k
        WHERE k.consent_ids && (SELECT coalesce(array_agg(id), '{}') FROM ecosystem_consents WHERE tenant_id=$1) ORDER BY k.created_at DESC LIMIT 100`, [tenantId])).rows,
    }));
    return c.json({
      indicators: CONTRIBUTION_INDICATORS,
      consents: r.consents.map((x) => ({ id: num(x.id), jurisdiction: x.jurisdiction, indicator: x.indicator, grantedAt: iso(x.granted_at), revokedAt: iso(x.revoked_at), active: x.revoked_at == null })),
      // Transparency: every contribution that used this organisation's data (aggregated with others).
      usedIn: r.used.map((x) => ({ id: x.id, jurisdiction: x.jurisdiction, indicator: x.indicator, period: x.period_label, state: x.state, at: iso(x.created_at) })),
    });
  });

  app.post('/v1/ecosystem/consents', async (c) => {
    enabled();
    const p = requireAuth(c);
    const req = await body(c, ConsentIn);
    if (!isOrgAdmin(p, req.tenantId)) throw new ApiError('forbidden', 'only the organisation\'s administrator manages its reporting consent');
    const out = await deps.db.sys(async (q) => {
      const t = (await q.query<Row>('SELECT territory FROM tenants WHERE id=$1', [req.tenantId])).rows[0];
      const j = (await q.query<Row>('SELECT code FROM transition_jurisdictions WHERE code=$1', [req.jurisdiction])).rows[0];
      if (!t || !j) throw notFound('jurisdiction');
      if (t.territory !== req.jurisdiction) throw new ApiError('unprocessable', 'an organisation contributes only to the jurisdiction it operates in');
      const cur = (await q.query<Row>('SELECT id FROM ecosystem_consents WHERE tenant_id=$1 AND jurisdiction=$2 AND indicator=$3 AND revoked_at IS NULL', [req.tenantId, req.jurisdiction, req.indicator])).rows[0];
      if (cur) return { id: num(cur.id), changed: false };
      const id = num((await q.query<Row>(`INSERT INTO ecosystem_consents (tenant_id,jurisdiction,indicator,granted_by,granted_at) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
        [req.tenantId, req.jurisdiction, req.indicator, p.userId, deps.now().toISOString()])).rows[0]!.id);
      await audit(q, c, { tenantId: req.tenantId, action: 'ecosystem.consent.granted', category: 'consent', targetType: 'ecosystem_consent', targetId: String(id), detail: { jurisdiction: req.jurisdiction, indicator: req.indicator } });
      return { id, changed: true };
    });
    return c.json({ ...out, active: true }, out.changed ? 201 : 200);
  });

  app.post('/v1/ecosystem/consents/revoke', async (c) => {
    enabled();
    const p = requireAuth(c);
    const req = await body(c, ConsentIn);
    if (!isOrgAdmin(p, req.tenantId)) throw new ApiError('forbidden', 'only the organisation\'s administrator manages its reporting consent');
    const out = await deps.db.sys(async (q) => {
      const cur = (await q.query<Row>('SELECT id FROM ecosystem_consents WHERE tenant_id=$1 AND jurisdiction=$2 AND indicator=$3 AND revoked_at IS NULL FOR UPDATE', [req.tenantId, req.jurisdiction, req.indicator])).rows[0];
      if (!cur) throw notFound('consent');
      const now = deps.now().toISOString();
      await q.query('UPDATE ecosystem_consents SET revoked_at=$2, revoked_by=$3 WHERE id=$1', [cur.id, now, p.userId]);
      // Contributions under review that relied on this consent are withdrawn; accepted ones keep their history.
      const w = (await q.query<Row>(`UPDATE ecosystem_contributions SET state='withdrawn', updated_at=$2 WHERE $1 = ANY(consent_ids) AND state IN ('submitted','reviewed') RETURNING id, state`, [cur.id, now])).rows;
      for (const x of w) await q.query(`INSERT INTO ecosystem_contribution_events (contribution_id,from_state,to_state,actor_user_id,actor_role,note,at) VALUES ($1,NULL,'withdrawn',NULL,'system',$2,$3)`, [x.id, 'a contributing organisation revoked its consent', now]);
      await audit(q, c, { tenantId: req.tenantId, action: 'ecosystem.consent.revoked', category: 'consent', targetType: 'ecosystem_consent', targetId: String(cur.id), detail: { jurisdiction: req.jurisdiction, indicator: req.indicator, withdrawnContributions: w.length } });
      return { id: num(cur.id), withdrawnContributions: w.length };
    });
    return c.json({ ...out, active: false });
  });

  // ── Institutional side ──
  const Prep = z.object({ indicator: INDICATOR, period: PERIOD });
  async function prepare(p: Principal, code: string, req: z.infer<typeof Prep>) {
    const j = (await deps.db.sys((q) => q.query<Row>('SELECT demonstration FROM transition_jurisdictions WHERE code=$1', [code]))).rows[0];
    if (!j) throw notFound('jurisdiction');
    if (j.demonstration && deps.cfg.REPORTS_INCLUDE_SYNTHETIC !== 'on') throw new ApiError('conflict', 'demonstration jurisdictions hold synthetic data only, which this environment does not report');
    return deps.db.sys(async (q) => {
      const consents = (await activeConsents(q, code, req.indicator)).rows;
      const result = await computeContribution(q, { code, indicator: contributionIndicator(req.indicator)!, period: req.period, demonstration: !!j.demonstration, consenting: consents.map((x) => String(x.tenant_id)), now: deps.now() });
      return { result, consentIds: consents.map((x) => num(x.id)), demonstration: !!j.demonstration };
    });
  }

  app.post('/v1/transition/jurisdictions/:code/contributions/preview', async (c) => {
    enabled();
    const p = requireAuth(c);
    const code = CODE.parse(c.req.param('code'));
    if (!(await rolesIn(p, code)).has('contributor')) throw new ApiError('forbidden', 'the contributor role is required for this jurisdiction');
    const req = await body(c, Prep);
    const { result } = await prepare(p, code, req);
    await deps.db.sys((q) => audit(q, c, { tenantId: null, action: 'ecosystem.contribution.previewed', category: 'data_access', targetType: 'jurisdiction', targetId: code, detail: { indicator: req.indicator, period: req.period, status: result.status } }));
    return c.json({ ...result, stored: false, note: 'Preview only: nothing was stored. Submitting hands it to this jurisdiction\'s reviewers; Tropos never publishes it.' });
  });

  const SubmitIn = Prep.extend({ agencyId: z.string().max(64), note: z.string().max(1000).optional() });
  app.post('/v1/transition/jurisdictions/:code/contributions', async (c) => {
    enabled();
    const p = requireAuth(c);
    const code = CODE.parse(c.req.param('code'));
    if (!(await rolesIn(p, code)).has('contributor')) throw new ApiError('forbidden', 'the contributor role is required for this jurisdiction');
    const req = await body(c, SubmitIn);
    const own = (await deps.db.tx({ tenantIds: [], userId: p.userId }, (q) => q.query<Row>(`SELECT 1 FROM transition_members WHERE user_id=$1 AND jurisdiction=$2 AND agency_id=$3 AND role='contributor'`, [p.userId, code, req.agencyId]))).rows[0];
    if (!own) throw new ApiError('forbidden', 'you can submit only on behalf of your own agency');
    const { result, consentIds, demonstration } = await prepare(p, code, req);
    if (result.status === 'no_consent' || result.status === 'no_data' || result.status === 'suppressed')
      throw new ApiError('unprocessable', `nothing to contribute (${result.status.replace('_', ' ')}); nothing was stored`, { status: result.status });
    const out = await deps.db.sys(async (q) => {
      const prev = (await q.query<Row>('SELECT max(version) v FROM ecosystem_contributions WHERE jurisdiction=$1 AND indicator=$2 AND period_label=$3', [code, req.indicator, req.period])).rows[0];
      const id = newId('ctb'), now = deps.now().toISOString();
      await q.query(`INSERT INTO ecosystem_contributions (id,jurisdiction,agency_id,indicator,period_label,version,state,synthetic,payload,consent_ids,submitted_by,created_at,updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,'submitted',$7,$8,$9,$10,$11,$11)`, [id, code, req.agencyId, req.indicator, req.period, num(prev?.v) + 1, demonstration, JSON.stringify(result), consentIds, p.userId, now]);
      await q.query(`INSERT INTO ecosystem_contribution_events (contribution_id,from_state,to_state,actor_user_id,actor_role,note,at) VALUES ($1,NULL,'submitted',$2,'contributor',$3,$4)`, [id, p.userId, req.note ?? null, now]);
      await audit(q, c, { tenantId: null, action: 'ecosystem.contribution.submitted', category: 'data_access', targetType: 'ecosystem_contribution', targetId: id, detail: { jurisdiction: code, indicator: req.indicator, period: req.period, status: result.status, organisations: result.coverage.consentingOrganisationsWithData } });
      return { id, version: num(prev?.v) + 1 };
    }).catch((e) => { if ((e as { code?: string }).code === '23505') throw new ApiError('conflict', 'a contribution for this indicator and period is already under review'); throw e; });
    return c.json({ ...out, state: 'submitted', status: result.status }, 201);
  });

  app.get('/v1/transition/jurisdictions/:code/contributions', async (c) => {
    enabled();
    const p = requireAuth(c);
    const code = CODE.parse(c.req.param('code'));
    staff(await rolesIn(p, code));
    const rows = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM ecosystem_contributions WHERE jurisdiction=$1 ORDER BY created_at DESC LIMIT 200', [code]))).rows;
    return c.json({ data: rows.map(dto) });
  });

  const load = async (p: Principal, id: string) => {
    const r = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM ecosystem_contributions WHERE id=$1', [id]))).rows[0];
    if (!r) throw notFound('contribution');
    const roles = await rolesIn(p, String(r.jurisdiction)).catch(() => { throw notFound('contribution'); });
    return { r, roles };
  };
  app.get('/v1/transition/contributions/:id', async (c) => {
    enabled();
    const p = requireAuth(c);
    const { r, roles } = await load(p, c.req.param('id'));
    staff(roles);
    const ev = (await deps.db.sys((q) => q.query<Row>('SELECT from_state, to_state, actor_user_id, actor_role, note, at FROM ecosystem_contribution_events WHERE contribution_id=$1 ORDER BY id', [r.id]))).rows;
    const payload = typeof r.payload === 'string' ? JSON.parse(r.payload) : r.payload;
    return c.json({ ...dto(r), contribution: payload, history: ev.map((e) => ({ from: e.from_state, to: e.to_state, role: e.actor_role, actorIsYou: e.actor_user_id === p.userId, note: e.note, at: iso(e.at) })) });
  });

  const Decide = z.object({ action: z.enum(['review', 'return', 'accept']), note: z.string().max(1000).optional() });
  app.post('/v1/transition/contributions/:id/decision', async (c) => {
    enabled();
    const p = requireAuth(c);
    const req = await body(c, Decide);
    const { r, roles } = await load(p, c.req.param('id'));
    const rule = CONTRIBUTION_RULES[req.action];
    const role = rule.role.find((x) => roles.has(x as TrRole));
    if (!role) throw new ApiError('forbidden', `the ${rule.role.join(' or ')} role is required`);
    if (r.submitted_by === p.userId) throw new ApiError('forbidden', 'separation of duties: you prepared this contribution');
    if (req.action === 'accept' && r.reviewed_by === p.userId) throw new ApiError('forbidden', 'separation of duties: the reviewer does not also accept');
    if (!(rule.from as readonly string[]).includes(String(r.state))) throw new ApiError('conflict', `a ${r.state} contribution cannot be ${req.action === 'accept' ? 'accepted' : req.action === 'review' ? 'reviewed' : 'returned'}`);
    if (req.action === 'return' && !req.note) throw new ApiError('unprocessable', 'say why it is returned');
    const now = deps.now().toISOString();
    await deps.db.sys(async (q) => {
      const upd = await q.query(`UPDATE ecosystem_contributions SET state=$2, updated_at=$3, reviewed_by=CASE WHEN $4='review' THEN $5 ELSE reviewed_by END, accepted_by=CASE WHEN $4='accept' THEN $5 ELSE accepted_by END
        WHERE id=$1 AND state=$6 RETURNING id`, [r.id, rule.to, now, req.action, p.userId, r.state]);
      if (!upd.rows.length) throw new ApiError('conflict', 'the contribution changed meanwhile; reload it');
      await q.query(`INSERT INTO ecosystem_contribution_events (contribution_id,from_state,to_state,actor_user_id,actor_role,note,at) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [r.id, r.state, rule.to, p.userId, role, req.note ?? null, now]);
      await audit(q, c, { tenantId: null, action: `ecosystem.contribution.${rule.to}`, category: 'data_access', targetType: 'ecosystem_contribution', targetId: String(r.id), detail: { jurisdiction: r.jurisdiction, role } });
    }).catch((e) => { if ((e as { code?: string }).code === '23514') throw new ApiError('forbidden', 'separation of duties'); throw e; });
    return c.json({ id: r.id, state: rule.to, publishedByTropos: false });
  });
}
