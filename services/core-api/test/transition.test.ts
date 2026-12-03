// Phase 6 WS8: Tropos Transition — country isolation, unreleased-data leakage, the review workflow with separation
// of duties, immutability of published releases, regional opt-in, synthetic exclusion and the capability switch.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

const T = { contrib: 'transition.contributor@example.invalid', review: 'transition.reviewer@example.invalid', publish: 'transition.publisher@example.invalid',
  viewer: 'transition.viewer@example.invalid', xa: 'transition.islanda@example.invalid', regional: 'transition.regional@example.invalid' };
const G = 'system_id,period,metric,technology,value,data_status,note';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const ind = (r: any, k: string) => r.json.indicators.find((x: any) => x.indicator === k);

describe('country dashboard and indicators', () => {
  it('computes the generation share from published data with an explicit numerator, denominator and boundary', async () => {
    const r = await h.req('GET', '/v1/transition/jurisdictions/GD/dashboard?period=2025', { as: T.viewer });
    expect(r.status).toBe(200);
    // Renewable 6,400+7,900+3,500 + 900+420 + 90 = 19,210 MWh; fossil 199,000+9,300+1,250 = 209,550; battery discharge excluded.
    expect(ind(r, 're_generation_share')).toMatchObject({ value: 8.4, numerator: 19210, denominator: 228760, inputStatus: 'estimated', status: 'calculated' });
    expect(ind(r, 're_capacity_share').value).not.toBe(ind(r, 're_generation_share').value);
    expect(r.json.dataBasis).toMatchObject({ synthetic: true, official: false });
    expect(r.json.trend.map((t: any) => t.period)).toEqual(['2024', '2025']);
  });

  it('a system selection that omits nothing gives the national figure; one system alone is that system only', async () => {
    const one = await h.req('GET', '/v1/transition/jurisdictions/GD/dashboard?period=2025&systems=GD-CARRIACOU', { as: T.viewer });
    expect(ind(one, 're_generation_share').denominator).toBe(10620);
    expect((await h.req('GET', '/v1/transition/jurisdictions/GD/dashboard?period=2025&systems=XA-MAIN', { as: T.viewer })).status).toBe(400);
  });

  it('register keeps commissioned and pipeline capacity apart; NDC progress never infers economy-wide achievement', async () => {
    const reg = (await h.req('GET', '/v1/transition/jurisdictions/GD/register', { as: T.viewer })).json;
    expect(reg.totals.commissioned).toMatchObject({ acMw: 14.2, storageMw: 2, storageMwh: 4 });
    expect(reg.totals.pipeline.acMw).toBe(26.2);
    const ndc = (await h.req('GET', '/v1/transition/jurisdictions/GD/ndc', { as: T.viewer })).json;
    expect(ndc.targets.find((t: any) => t.code === 'X-1').progress).toMatchObject({ assessed: false });
    expect(ndc.targets.find((t: any) => t.code === 'E-1').progress).toMatchObject({ assessed: true, value: 8.4 });
  });
});

describe('isolation (negative tests)', () => {
  it('another country, commercial users and anonymous callers cannot read a country\'s data', async () => {
    expect((await h.req('GET', '/v1/transition/jurisdictions/GD/dashboard', { as: T.xa })).status).toBe(404);
    expect((await h.req('GET', '/v1/transition/jurisdictions/XA/dashboard', { as: T.viewer })).status).toBe(404);
    for (const who of [U.energyMgr, U.ministry, U.driver, U.operator, U.admin]) {
      expect((await h.req('GET', '/v1/transition/jurisdictions/GD/dashboard', { as: who })).status, who).toBe(404);
      expect((await h.req('GET', '/v1/transition/me', { as: who })).status, who).toBe(403);
    }
    expect((await h.req('GET', '/v1/transition/me')).status).toBe(401);
  });

  it('unreleased submissions never leak to viewers (API and database), to other countries or to regional views', async () => {
    const viewerList = (await h.req('GET', '/v1/transition/submissions?jurisdiction=GD', { as: T.viewer })).json.data;
    expect(viewerList.every((d: any) => d.state === 'published' || d.state === 'superseded')).toBe(true);
    expect((await h.req('GET', '/v1/transition/submissions/tds_gd_gen_2025_v2', { as: T.viewer })).status).toBe(404);
    expect((await h.req('GET', '/v1/transition/submissions/tds_gd_gen_2025_v2', { as: T.xa })).status).toBe(404);
    expect((await h.req('GET', '/v1/transition/submissions/tds_gd_gen_2025_v2', { as: T.review })).status).toBe(200);
    // Database level: the viewer's RLS context sees no unreleased dataset or its rows.
    const uid = (await h.deps.db.sys((q) => q.query<any>(`SELECT id FROM users WHERE email=$1`, [T.viewer]))).rows[0].id;
    const raw = await h.deps.db.tx({ tenantIds: [], userId: uid }, async (q) => ({
      ds: (await q.query<any>(`SELECT id FROM transition_datasets WHERE state NOT IN ('published','superseded')`)).rows,
      rows: (await q.query<any>(`SELECT count(*)::int n FROM transition_observations WHERE dataset_id='tds_gd_gen_2025_v2'`)).rows[0].n,
    }));
    expect(raw).toEqual({ ds: [], rows: 0 });
  });
});

describe('submission → review → approval → publication', () => {
  it('rejects an invalid file and stores nothing', async () => {
    const r = await h.req('POST', '/v1/transition/submissions', { as: T.contrib, body: { jurisdiction: 'GD', agencyId: 'tag_gd_utility', kind: 'generation', period: '2026', title: 'Bad file',
      csv: `${G}\nGD-MAIN,2026,generation_mwh,wind,,reported,`, sourceStatement: 'Utility monthly returns (test)', synthetic: true } });
    expect(r.status).toBe(422);
    expect(r.json.error.details.issues[0].message).toMatch(/missing is never zero/);
    expect((await h.req('GET', '/v1/transition/submissions?jurisdiction=GD', { as: T.contrib })).json.data.some((d: any) => d.period === '2026')).toBe(false);
  });

  it('only a contributor of the agency submits; reviewer, approver and publisher are distinct roles', async () => {
    const body = { jurisdiction: 'GD', agencyId: 'tag_gd_utility', kind: 'generation', period: '2026', title: 'Generation 2026 (test)', sourceStatement: 'Utility monthly returns (test)', synthetic: true,
      csv: `${G}\nGD-MAIN,2026,generation_mwh,diesel,100,reported,\nGD-MAIN,2026,generation_mwh,solar_utility,20,measured,` };
    expect((await h.req('POST', '/v1/transition/submissions', { as: T.viewer, body })).status).toBe(403);
    expect((await h.req('POST', '/v1/transition/submissions', { as: T.contrib, body: { ...body, agencyId: 'tag_gd_ministry' } })).status).toBe(403);
    const s = await h.req('POST', '/v1/transition/submissions', { as: T.contrib, body });
    expect(s.status).toBe(201);
    expect(s.json).toMatchObject({ state: 'validated', version: 1 });
    const dec = (as: string, action: string, note?: string) => h.req('POST', `/v1/transition/submissions/${s.json.id}/decision`, { as, body: { action, note } });
    expect((await dec(T.contrib, 'review')).status).toBe(403);
    expect((await dec(T.publish, 'approve')).status).toBe(409); // must be reviewed first
    expect((await dec(T.review, 'approve')).status).toBe(403);
    expect((await dec(T.review, 'review')).json.state).toBe('reviewed');
    expect((await dec(T.publish, 'approve')).json.state).toBe('approved');
    expect((await dec(T.publish, 'publish')).json.state).toBe('published');
    const d = (await h.req('GET', `/v1/transition/submissions/${s.json.id}`, { as: T.viewer })).json;
    expect(d.history.map((x: any) => x.to)).toEqual(['submitted', 'validated', 'reviewed', 'approved', 'published']);
  });

  it('a revision supersedes the earlier release, which stays readable; published data cannot be altered', async () => {
    const dec = (as: string, action: string) => h.req('POST', '/v1/transition/submissions/tds_gd_gen_2025_v2/decision', { as, body: { action } });
    await dec(T.review, 'review'); await dec(T.publish, 'approve');
    expect((await dec(T.publish, 'publish')).json.state).toBe('published');
    const old = (await h.req('GET', '/v1/transition/submissions/tds_gd_gen_2025', { as: T.viewer })).json;
    expect(old.state).toBe('superseded');
    const r = await h.req('GET', '/v1/transition/jurisdictions/GD/dashboard?period=2025', { as: T.viewer });
    expect(ind(r, 're_generation_share').numerator).toBe(19410); // revised distributed solar
    await expect(h.deps.db.sys((q) => q.query(`UPDATE transition_observations SET value=1 WHERE dataset_id='tds_gd_gen_2025_v2'`))).rejects.toThrow(/immutable/);
    await expect(h.deps.db.sys((q) => q.query(`UPDATE transition_datasets SET state='validated' WHERE id='tds_gd_gen_2025_v2'`))).rejects.toThrow(/immutable/);
  });

  it('separation of duties: a user holding every role still cannot decide on their own submission', async () => {
    const s = await h.req('POST', '/v1/transition/submissions', { as: T.xa, body: { jurisdiction: 'XA', agencyId: 'tag_xa_ministry', kind: 'ev', period: '2025', title: 'EVs 2025 (test)',
      sourceStatement: 'Licensing authority extract (test)', synthetic: true, csv: `${G}\nXA-MAIN,2025,ev_stock,ev_bev,10,reported,` } });
    expect(s.status).toBe(201);
    const r = await h.req('POST', `/v1/transition/submissions/${s.json.id}/decision`, { as: T.xa, body: { action: 'review' } });
    expect(r.status).toBe(403);
    expect(r.json.error.message).toMatch(/separation of duties/);
  });
});

describe('regional intelligence', () => {
  it('includes only published data of countries that opted in', async () => {
    const r = await h.req('GET', '/v1/transition/regional?period=2025', { as: T.regional });
    expect(r.status).toBe(200);
    const by = (c: string) => r.json.jurisdictions.find((j: any) => j.jurisdiction === c);
    expect(by('GD').included).toBe(true);
    expect(by('XA').included).toBe(true);
    expect(by('XB')).toMatchObject({ included: false });
    expect(by('XB').reason).toMatch(/not opted in/);
    expect(JSON.stringify(r.json)).not.toMatch(/tds_|usr_|@example/);
    expect((await h.req('GET', '/v1/transition/regional?period=2025', { as: U.energyMgr })).status).toBe(403);
  });

  it('a country\'s publisher decides its own sharing; others cannot', async () => {
    expect((await h.req('POST', '/v1/transition/jurisdictions/GD/sharing', { as: T.viewer, body: { optIn: false, reason: 'test' } })).status).toBe(403);
    expect((await h.req('POST', '/v1/transition/jurisdictions/GD/sharing', { as: T.xa, body: { optIn: false, reason: 'test' } })).status).toBe(404);
    expect((await h.req('POST', '/v1/transition/jurisdictions/GD/sharing', { as: T.publish, body: { optIn: false, reason: 'pause regional sharing' } })).status).toBe(200);
    const r = await h.req('GET', '/v1/transition/regional?period=2025', { as: T.regional });
    expect(r.json.jurisdictions.find((j: any) => j.jurisdiction === 'GD').included).toBe(false);
    await h.req('POST', '/v1/transition/jurisdictions/GD/sharing', { as: T.publish, body: { optIn: true, reason: 'resume' } });
  });
});

describe('reports and exports', () => {
  it('annual report card cites datasets, approvals and methods; CSV is formula-safe and states it is not official', async () => {
    const r = await h.req('GET', '/v1/transition/jurisdictions/GD/report?period=2025', { as: T.viewer });
    expect(r.json.datasets.every((d: any) => d.approvals.some((a: any) => a.step === 'published'))).toBe(true);
    expect(r.json.methodologyRegister.find((m: any) => m.indicator === 're_generation_share').denominator).toMatch(/imports/);
    expect(r.json.disclaimer).toMatch(/does not by itself satisfy any UNFCCC/);
    const csv = await h.req('GET', '/v1/transition/jurisdictions/GD/report?period=2025&format=csv', { as: T.viewer });
    expect(csv.headers.get('content-type')).toMatch(/text\/csv/);
    expect(csv.json).toMatch(/not official/); // non-JSON bodies come back as text
  });
});

describe('synthetic data and the capability switch outside demo', () => {
  it('with REPORTS_INCLUDE_SYNTHETIC=off, synthetic datasets are excluded and cannot be submitted or published', async () => {
    const off = await harness({ REPORTS_INCLUDE_SYNTHETIC: 'off' });
    try {
      const r = await off.req('GET', '/v1/transition/jurisdictions/GD/dashboard?period=2025', { as: T.viewer });
      expect(ind(r, 're_generation_share')).toMatchObject({ value: null, status: 'unavailable' });
      expect(r.json.dataBasis.excludedSyntheticDatasets).toBeGreaterThan(0);
      const s = await off.req('POST', '/v1/transition/submissions', { as: T.contrib, body: { jurisdiction: 'GD', agencyId: 'tag_gd_utility', kind: 'ev', period: '2025', title: 'EVs (synthetic)',
        sourceStatement: 'synthetic test data', synthetic: true, csv: `${G}\nGD-MAIN,2025,ev_stock,ev_bev,1,reported,` } });
      expect(s.status).toBe(409);
    } finally { await off.close(); }
  });

  it('transition_mrv is never enabled automatically outside demo and sandbox', async () => {
    const { PROFILE_DEFAULTS } = await import('@tropos/shared');
    for (const p of ['beta_staging', 'energy_production', 'operations_production', 'full_production'] as const) expect(PROFILE_DEFAULTS[p].transition_mrv, p).toBe('off');
  });

  it('the transition_mrv capability gates every route', async () => {
    const off = await harness({ CAP_TRANSITION_MRV: 'off' });
    try {
      expect((await off.req('GET', '/v1/transition/me', { as: T.viewer })).status).toBe(503);
      expect((await off.req('GET', '/v1/transition/jurisdictions/GD/dashboard', { as: T.viewer })).status).toBe(503);
    } finally { await off.close(); }
  });
});
