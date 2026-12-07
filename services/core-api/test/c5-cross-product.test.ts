// Phase C.5.5: cross-product reporting (Operations/Energy aggregates offered to a jurisdiction's institutions).
// Affirmative and negative cases: disabled by default, consent authority, missing and revoked consent, wrong tenant or
// jurisdiction, small counts (records and organisations), secondary suppression, partial coverage, no data, duplicates,
// synthetic exclusion, review with separation of duties, and isolation (no commercial identifiers reach the institution).
// Synthetic demonstration data only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CONTRIBUTION_MIN_ORGANISATIONS, CONTRIBUTION_MIN_RECORDS, contributionIndicator } from '@tropos/shared';
import { harness, U } from './helpers';
import { loadConfig } from '../src/config';
import { computeContribution } from '../src/modules/ecosystem-reporting';
import { suppressGroups } from '../src/services/aggregate';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
const REAP_ADMIN = 'c55.reap.admin@example.invalid', GREEN_ADMIN = 'c55.green.admin@example.invalid', GOG_ADMIN = U.orgAdmin;
const CONTRIB = 'transition.contributor@example.invalid', REVIEWER = 'transition.reviewer@example.invalid', PUBLISHER = 'transition.publisher@example.invalid';
const VIEWER = 'transition.viewer@example.invalid', XA = 'transition.islanda@example.invalid';
const SESSIONS = 'ops.charging_sessions', ENERGY = 'ops.charging_energy_mwh', GEN = 'energy.monitored_generation_mwh';

beforeAll(async () => {
  h = await harness({ CROSS_PRODUCT_REPORTING: 'on' });
  // Two synthetic organisation administrators (the fixtures have none for these operators).
  for (const [id, email, tenant] of [['usr_c55_reap_admin', REAP_ADMIN, 'ten_reap'], ['usr_c55_green_admin', GREEN_ADMIN, 'ten_green']]) {
    await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ($1,$2,'SYNTHETIC C.5.5 admin',false)`, [id, email]);
    await sys(`INSERT INTO memberships (user_id,tenant_id,role) VALUES ($1,$2,'org_admin')`, [id, tenant]);
  }
});
afterAll(async () => { await h.close(); });

const consent = (as: string, tenantId: string, indicator = SESSIONS, jurisdiction = 'GD') => h.req('POST', '/v1/ecosystem/consents', { as, body: { tenantId, jurisdiction, indicator } });
const revoke = (as: string, tenantId: string, indicator = SESSIONS, jurisdiction = 'GD') => h.req('POST', '/v1/ecosystem/consents/revoke', { as, body: { tenantId, jurisdiction, indicator } });
const preview = (indicator: string, period: string, as = CONTRIB, code = 'GD') => h.req('POST', `/v1/transition/jurisdictions/${code}/contributions/preview`, { as, body: { indicator, period } });
const submit = (indicator: string, period: string, as = CONTRIB, agencyId = 'tag_gd_utility') => h.req('POST', '/v1/transition/jurisdictions/GD/contributions', { as, body: { indicator, period, agencyId } });
const decide = (id: string, as: string, action: string, note?: string) => h.req('POST', `/v1/transition/contributions/${id}/decision`, { as, body: { action, ...(note ? { note } : {}) } });
/** Independent count of completed synthetic sessions at sites of the given operators in a local month. */
const sessionsIn = async (tenants: string[], month: string) => Number((await sys(`SELECT count(*)::int n FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id
  WHERE cs.state='completed' AND cs.simulated AND s.territory='GD' AND s.tenant_id = ANY($1) AND to_char(cs.ended_at AT TIME ZONE 'America/Grenada','YYYY-MM')=$2
  AND cs.meter_stop_wh IS NOT NULL AND cs.meter_start_wh IS NOT NULL`, [tenants, month]))[0].n);

describe('C.5.5 cross-product reporting', () => {
  it('is disabled by default and refused in production; disabled routes answer 503 before doing anything', async () => {
    expect(loadConfig({ TROPOS_ENV: 'test' } as NodeJS.ProcessEnv).CROSS_PRODUCT_REPORTING).toBe('off');
    const prod = { TROPOS_ENV: 'production', AUTH_MODE: 'oidc', OIDC_ISSUER: 'https://idp.example.invalid', OIDC_JWKS_URL: 'https://idp.example.invalid/jwks', OIDC_AUDIENCE: 'tropos',
      DATABASE_URL: 'postgres://db', SESSION_SECRET: 'x'.repeat(48), RATE_LIMIT_STORE: 'postgres', UPLOAD_SCANNER: 'clamav', AUTO_SEED: 'off', DEPLOYMENT_PROFILE: 'energy_production' };
    expect(loadConfig(prod as never).CROSS_PRODUCT_REPORTING).toBe('off');
    expect(() => loadConfig({ ...prod, CROSS_PRODUCT_REPORTING: 'on' } as never)).toThrow(/CROSS_PRODUCT_REPORTING=on is not allowed in production/);
    h.deps.cfg.CROSS_PRODUCT_REPORTING = 'off';
    try {
      expect((await consent(REAP_ADMIN, 'ten_reap')).status).toBe(503);
      expect((await preview(SESSIONS, '2026-10')).json.error.code).toBe('capability_disabled');
      expect((await sys(`SELECT count(*)::int n FROM ecosystem_consents`))[0].n).toBe(0);
    } finally { h.deps.cfg.CROSS_PRODUCT_REPORTING = 'on'; }
  });

  it('with no consent nothing is aggregated: the value is unknown (null), never zero', async () => {
    const r = await preview(SESSIONS, '2026-10');
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ status: 'no_consent', total: { value: null, status: 'no_data' }, coverage: { level: 'none', consentingOrganisationsWithData: 0, troposOrganisationsWithData: 3 }, stored: false });
    expect((await submit(SESSIONS, '2026-10')).status).toBe(422);
    expect((await sys(`SELECT count(*)::int n FROM ecosystem_contributions`))[0].n).toBe(0);
  });

  it('only the organisation\'s own administrator grants consent, for its own jurisdiction; repeats are idempotent and audited', async () => {
    expect((await consent(U.operator, 'ten_reap')).status).toBe(403); // charge operator of the same organisation
    expect((await consent(U.admin, 'ten_reap')).status).toBe(403); // platform administrator cannot consent for a customer
    expect((await consent(GOG_ADMIN, 'ten_reap')).status).toBe(403); // another organisation's administrator
    expect((await consent(REAP_ADMIN, 'ten_reap', SESSIONS, 'XA')).status).toBe(422); // a jurisdiction it does not operate in
    expect((await consent(REAP_ADMIN, 'ten_reap', SESSIONS, 'ZZ')).status).toBe(404);
    expect((await consent(REAP_ADMIN, 'ten_reap', 'ops.driver_names')).status).toBe(400);
    const a = await consent(REAP_ADMIN, 'ten_reap');
    expect(a.status).toBe(201);
    expect((await consent(REAP_ADMIN, 'ten_reap')).json).toMatchObject({ id: a.json.id, changed: false });
    expect((await sys(`SELECT count(*)::int n FROM audit_events WHERE action='ecosystem.consent.granted' AND tenant_id='ten_reap'`))[0].n).toBe(1);
    expect((await h.req('GET', '/v1/ecosystem/consents?tenantId=ten_reap', { as: GOG_ADMIN })).status).toBe(403);
    expect((await h.req('GET', '/v1/ecosystem/consents?tenantId=ten_reap', { as: REAP_ADMIN })).json.consents).toEqual([expect.objectContaining({ indicator: SESSIONS, jurisdiction: 'GD', active: true })]);
  });

  it('one organisation alone is suppressed (its own figure would be disclosed) and cannot be submitted', async () => {
    expect(CONTRIBUTION_MIN_ORGANISATIONS).toBe(2);
    const r = (await preview(SESSIONS, '2026-10')).json;
    expect(r).toMatchObject({ status: 'suppressed', total: { value: null, records: null, status: 'suppressed' }, coverage: { consentingOrganisationsWithData: 1 } });
    expect(r.cells.find((c: any) => c.period === '2026-10')).toMatchObject({ value: null, status: 'suppressed' });
    expect((await submit(SESSIONS, '2026-10')).status).toBe(422);
  });

  it('two consenting operators: the aggregate equals an independent count; coverage is partial and nothing is scaled up', async () => {
    expect((await consent(GREEN_ADMIN, 'ten_green')).status).toBe(201);
    const r = (await preview(SESSIONS, '2026-10')).json;
    const expected = await sessionsIn(['ten_reap', 'ten_green'], '2026-10');
    expect(expected).toBeGreaterThanOrEqual(CONTRIBUTION_MIN_RECORDS);
    expect(r).toMatchObject({ status: 'published', total: { value: expected, records: expected, status: 'published' }, synthetic: true,
      coverage: { level: 'partial', consentingOrganisationsWithData: 2, troposOrganisationsWithData: 3 },
      suppression: { minRecords: 5, minOrganisations: 2, secondary: true }, provenance: { methodVersion: 'tropos.contrib.v1' } });
    expect(r.indicator).toMatchObject({ id: SESSIONS, unit: 'sessions', definition: expect.any(String), scope: expect.stringContaining('consenting operators only') });
    // Energy (MWh) needs its own consent: none yet, so nothing is aggregated for it.
    expect((await preview(ENERGY, '2026-10')).json.status).toBe('no_consent');
  });

  it('an annual period: months without data are "no data" (null), not zero', async () => {
    const r = (await preview(SESSIONS, '2026')).json;
    expect(r.cells).toHaveLength(12);
    expect(r.cells.find((c: any) => c.period === '2026-03')).toEqual({ period: '2026-03', value: null, records: null, status: 'no_data' });
    const sum = r.cells.filter((c: any) => c.status === 'published').reduce((s: number, c: any) => s + c.value, 0);
    expect(r.total.value).toBe(sum);
    const none = (await preview(SESSIONS, '2025')).json;
    expect(none).toMatchObject({ status: 'no_data', total: { value: null } });
    expect((await submit(SESSIONS, '2025')).status).toBe(422);
  });

  it('only a contributor of the jurisdiction prepares; isolation from other jurisdictions and from commercial users', async () => {
    expect((await preview(SESSIONS, '2026-10', REVIEWER)).status).toBe(403);
    expect((await preview(SESSIONS, '2026-10', VIEWER)).status).toBe(403);
    expect((await preview(SESSIONS, '2026-10', REAP_ADMIN)).status).toBe(404); // a commercial administrator is not an institution
    expect((await preview(SESSIONS, '2026-10', U.admin)).status).toBe(404);
    expect((await preview(SESSIONS, '2026-10', XA)).status).toBe(404); // Island A's officer cannot prepare for Grenada
    // GD consents never count for another jurisdiction.
    expect((await preview(SESSIONS, '2026-10', XA, 'XA')).json).toMatchObject({ status: 'no_consent', total: { value: null } });
    expect((await submit(SESSIONS, '2026-10', CONTRIB, 'tag_gd_regulator')).status).toBe(403); // not their agency
  });

  let accepted = '';
  it('submission → review → acceptance by different people; duplicates refused; nothing published; no identifiers inside', async () => {
    const s = await submit(SESSIONS, '2026-10');
    expect(s.status).toBe(201);
    const id = s.json.id as string;
    expect((await submit(SESSIONS, '2026-10')).status).toBe(409); // one open contribution per indicator and period
    // Visibility: contributor, reviewer, publisher; not viewers; not other jurisdictions or commercial users.
    expect((await h.req('GET', '/v1/transition/jurisdictions/GD/contributions', { as: VIEWER })).status).toBe(403);
    expect((await h.req('GET', `/v1/transition/contributions/${id}`, { as: VIEWER })).status).toBe(403);
    expect((await h.req('GET', `/v1/transition/contributions/${id}`, { as: XA })).status).toBe(404);
    expect((await h.req('GET', `/v1/transition/contributions/${id}`, { as: REAP_ADMIN })).status).toBe(404);
    const detail = await h.req('GET', `/v1/transition/contributions/${id}`, { as: REVIEWER });
    expect(detail.json).toMatchObject({ state: 'submitted', publishedByTropos: false, contribution: { status: 'published' } });
    const text = JSON.stringify(detail.json);
    for (const leak of ['ten_reap', 'ten_green', 'ten_gog', 'usr_', 'reap-grand-anse', 'REAP', 'Green Power', 'consent_ids', 'sess_', 'veh_', 'pay_']) expect(text).not.toContain(leak);
    // Order and roles: no acceptance before review; the reviewer cannot accept; return needs a reason.
    expect((await decide(id, PUBLISHER, 'accept')).status).toBe(409);
    expect((await decide(id, REVIEWER, 'accept')).status).toBe(403);
    expect((await decide(id, REVIEWER, 'return')).status).toBe(422);
    expect((await decide(id, VIEWER, 'review')).status).toBe(403);
    expect((await decide(id, REVIEWER, 'review')).json).toMatchObject({ state: 'reviewed' });
    expect((await decide(id, REVIEWER, 'review')).status).toBe(409);
    expect((await decide(id, PUBLISHER, 'accept')).json).toMatchObject({ state: 'accepted', publishedByTropos: false });
    expect((await decide(id, PUBLISHER, 'return', 'too late')).status).toBe(409);
    const hist = (await h.req('GET', `/v1/transition/contributions/${id}`, { as: CONTRIB })).json.history;
    expect(hist.map((x: any) => x.to)).toEqual(['submitted', 'reviewed', 'accepted']);
    expect(hist.map((x: any) => x.role)).toEqual(['contributor', 'reviewer', 'publisher']);
    const acts = (await sys(`SELECT action FROM audit_events WHERE target_id=$1 ORDER BY id`, [id])).map((r) => r.action);
    expect(acts).toEqual(['ecosystem.contribution.submitted', 'ecosystem.contribution.reviewed', 'ecosystem.contribution.accepted']);
    // Nothing reached the published Transition record: no dataset or observation was created.
    expect((await sys(`SELECT count(*)::int n FROM transition_datasets WHERE title ILIKE '%contribution%' OR source_statement ILIKE '%Tropos Operations%'`))[0].n).toBe(0);
    // The commercial organisation sees that its data was used (transparency), without seeing the institution's review.
    const mine = (await h.req('GET', '/v1/ecosystem/consents?tenantId=ten_green', { as: GREEN_ADMIN })).json;
    expect(mine.usedIn).toEqual([expect.objectContaining({ id, indicator: SESSIONS, period: '2026-10', state: 'accepted' })]);
    accepted = id;
  });

  it('separation of duties holds even for a person with both roles, and in the database', async () => {
    await sys(`INSERT INTO transition_members (user_id,jurisdiction,agency_id,role) VALUES ('usr_tr_review','GD','tag_gd_regulator','publisher')`);
    try {
      const id = (await submit(SESSIONS, '2026-09')).json.id as string;
      expect((await decide(id, REVIEWER, 'review')).status).toBe(200);
      expect((await decide(id, REVIEWER, 'accept')).status).toBe(403); // now a publisher too, but they reviewed it
      await expect(sys(`UPDATE ecosystem_contributions SET state='accepted', accepted_by=reviewed_by WHERE id=$1`, [id])).rejects.toThrow();
      await expect(sys(`UPDATE ecosystem_contributions SET payload='{}'::jsonb WHERE id=$1`, [id])).rejects.toThrow(/never changes/);
      expect((await decide(id, PUBLISHER, 'return', 'Coverage too low for our purposes')).json.state).toBe('returned');
      await expect(sys(`UPDATE ecosystem_contributions SET state='submitted' WHERE id=$1`, [id])).rejects.toThrow(/returned and cannot change/);
    } finally {
      await sys(`DELETE FROM transition_members WHERE user_id='usr_tr_review' AND role='publisher'`);
    }
  });

  it('revoking consent withdraws contributions under review, keeps accepted ones, and excludes the organisation from then on', async () => {
    const id = (await submit(SESSIONS, '2026-11')).json.id as string;
    const r = await revoke(REAP_ADMIN, 'ten_reap');
    expect(r.json).toMatchObject({ active: false, withdrawnContributions: 1 });
    expect((await revoke(REAP_ADMIN, 'ten_reap')).status).toBe(404);
    expect((await h.req('GET', `/v1/transition/contributions/${id}`, { as: REVIEWER })).json.state).toBe('withdrawn');
    expect((await decide(id, REVIEWER, 'review')).status).toBe(409);
    expect((await h.req('GET', `/v1/transition/contributions/${accepted}`, { as: REVIEWER })).json.state).toBe('accepted');
    // Green alone is now below the organisation threshold.
    expect((await preview(SESSIONS, '2026-11')).json.status).toBe('suppressed');
    // Gog joins: two organisations again, and the figure no longer includes REAP.
    expect((await consent(GOG_ADMIN, 'ten_gog')).status).toBe(201);
    const p = (await preview(SESSIONS, '2026-11')).json;
    expect(p.total.value).toBe(await sessionsIn(['ten_green', 'ten_gog'], '2026-11'));
    expect(p.coverage).toMatchObject({ level: 'partial', consentingOrganisationsWithData: 2 });
    // Re-consent is a new grant; history keeps the revoked one.
    expect((await consent(REAP_ADMIN, 'ten_reap')).status).toBe(201);
    expect((await preview(SESSIONS, '2026-11')).json.coverage).toMatchObject({ level: 'all_tropos_organisations', consentingOrganisationsWithData: 3 });
    expect((await sys(`SELECT count(*)::int n FROM ecosystem_consents WHERE tenant_id='ten_reap'`))[0].n).toBe(2);
  });

  it('secondary suppression: when one month is withheld, the next smallest is withheld too, so it cannot be recovered from the total', async () => {
    // Pure rule.
    const small = (g: { n: number; orgs: number }) => g.n > 0 && (g.n < 5 || g.orgs < 2);
    expect(suppressGroups([{ n: 3, orgs: 2 }, { n: 40, orgs: 2 }, { n: 9, orgs: 2 }, { n: 0, orgs: 0 }], 5, small).map((g) => g.suppressed)).toEqual([true, false, true, false]);
    // Through the API: move four synthetic sessions (three REAP, one Green) into August.
    const ids = [...(await sys(`SELECT cs.id FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id WHERE cs.state='completed' AND s.tenant_id='ten_reap' AND to_char(cs.ended_at AT TIME ZONE 'America/Grenada','YYYY-MM')='2026-10' ORDER BY cs.id LIMIT 3`)),
      ...(await sys(`SELECT cs.id FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id WHERE cs.state='completed' AND s.tenant_id='ten_green' AND to_char(cs.ended_at AT TIME ZONE 'America/Grenada','YYYY-MM')='2026-10' ORDER BY cs.id LIMIT 1`))].map((r) => r.id);
    await sys(`UPDATE charging_sessions SET started_at='2026-08-15T14:00:00Z', ended_at='2026-08-15T15:00:00Z' WHERE id = ANY($1)`, [ids]);
    const r = (await preview(SESSIONS, '2026')).json;
    const cell = (m: string) => r.cells.find((c: any) => c.period === m);
    expect(cell('2026-08')).toMatchObject({ status: 'suppressed', value: null }); // 4 sessions: primary
    const published = r.cells.filter((c: any) => c.status === 'published');
    const smallestOther = ['2026-09', '2026-10', '2026-11'].map(cell).sort((a: any, b: any) => (a.records ?? Infinity) - (b.records ?? Infinity));
    expect(r.suppression.suppressedCells).toBe(2); // secondary
    expect(r.status).toBe('partly_suppressed');
    expect(published).toHaveLength(2);
    expect(smallestOther.filter((c: any) => c.status === 'suppressed')).toHaveLength(1);
    expect(r.total.value).toBe(await sessionsIn(['ten_reap', 'ten_green', 'ten_gog'], '2026-08') + await sessionsIn(['ten_reap', 'ten_green', 'ten_gog'], '2026-09') + await sessionsIn(['ten_reap', 'ten_green', 'ten_gog'], '2026-10') + await sessionsIn(['ten_reap', 'ten_green', 'ten_gog'], '2026-11'));
  });

  it('small groups of sites: monitored generation in Grenada (4 sites) is withheld, with quality exclusions counted', async () => {
    for (const [admin, t] of [[REAP_ADMIN, 'ten_reap'], [GOG_ADMIN, 'ten_gog']] as const) expect((await consent(admin, t, GEN)).status).toBe(201);
    // Harbour and Coral have no administrator account in the fixtures; consent is recorded for them directly (test setup).
    for (const t of ['ten_harbour', 'ten_coral']) await sys(`INSERT INTO ecosystem_consents (tenant_id,jurisdiction,indicator,granted_by,granted_at) VALUES ($1,'GD',$2,'usr_c55_reap_admin',now())`, [t, GEN]);
    const r = (await preview(GEN, '2026-11')).json;
    expect(r).toMatchObject({ status: 'suppressed', total: { value: null }, coverage: { consentingOrganisationsWithData: 3 }, indicator: { unit: 'MWh', record: 'monitored site' } });
    expect(r.quality.excludedRecords).toBeGreaterThan(0); // the missing intervals at a REAP site are counted, not filled
  });

  it('the application role cannot read consents or contributions at all (only the reviewed privileged module can)', async () => {
    for (const t of ['ecosystem_consents', 'ecosystem_contributions', 'ecosystem_contribution_events']) {
      await expect(h.deps.db.tx({ tenantIds: ['ten_reap'], userId: 'usr_c55_reap_admin' }, (q) => q.query(`SELECT * FROM ${t}`))).rejects.toThrow(/permission denied/);
      await expect(h.deps.db.tx({ tenantIds: [], userId: 'usr_tr_review' }, (q) => q.query(`SELECT * FROM ${t}`))).rejects.toThrow(/permission denied/);
    }
  });

  it('synthetic exclusion: a real jurisdiction never counts synthetic records; a demonstration one counts only synthetic records', async () => {
    const ind = contributionIndicator(SESSIONS)!;
    const all = ['ten_reap', 'ten_green', 'ten_gog'];
    const real = await h.deps.db.sys((q) => computeContribution(q, { code: 'GD', indicator: ind, period: '2026-10', demonstration: false, consenting: all, now: h.deps.now() }));
    expect(real).toMatchObject({ status: 'no_data', total: { value: null }, synthetic: false });
    const before = (await preview(SESSIONS, '2026-10')).json.total.value;
    const one = (await sys(`SELECT cs.id FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id WHERE cs.state='completed' AND s.tenant_id='ten_green' AND to_char(cs.ended_at AT TIME ZONE 'America/Grenada','YYYY-MM')='2026-10' ORDER BY cs.id DESC LIMIT 1`))[0].id;
    await sys(`UPDATE charging_sessions SET simulated=false WHERE id=$1`, [one]);
    expect((await preview(SESSIONS, '2026-10')).json.total.value).toBe(before - 1);
    // And where synthetic data is not reported at all, a demonstration jurisdiction is refused.
    h.deps.cfg.REPORTS_INCLUDE_SYNTHETIC = 'off';
    try { expect((await preview(SESSIONS, '2026-10')).status).toBe(409); } finally { h.deps.cfg.REPORTS_INCLUDE_SYNTHETIC = 'on'; }
  });
});
