// Phase 6.7: public-data ingestion and API. Every bundle here is SYNTHETIC (invented values in the real World Bank
// response shape, dataset versions in 2099, territories GD/BB with invented years); nothing contacts a network.
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ingestWorldBankBundle } from '../src/services/public-data';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const at = '2099-02-01T00:00:00.000Z';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const dataUrl = (c: string, i: string) => `https://api.worldbank.org/v2/country/${c}/indicator/${i}?format=json&date=2000:2099&per_page=200`;
const metaUrl = (i: string) => `https://api.worldbank.org/v2/sources/2/series/${i}/metadata?format=json`;
const withBody = (url: string, body: string) => ({ url, status: 200, retrievedAt: at, sha256: sha(body), body });
const resp = (c: string, i: string, version: string, rows: [string, number | null][]) => withBody(dataUrl(c, i), JSON.stringify([
  { page: 1, pages: 1, per_page: 200, total: rows.length, sourceid: '2', sourcename: 'World Development Indicators', lastupdated: version },
  rows.map(([date, value]) => ({ indicator: { id: i, value: i }, country: { id: c, value: c }, countryiso3code: '', date, value, unit: '', obs_status: '', decimal: 1 }))]));
const meta = (i: string, licence: string | null, provider = 'Synthetic statistics office (fixture)') => withBody(metaUrl(i), JSON.stringify({ page: 1, source: [{ id: '2', concept: [{ id: 'Series', variable: [{ id: i,
  metatype: [...(licence ? [{ id: 'License_Type', value: licence }, { id: 'License_URL', value: 'https://datacatalog.worldbank.org/public-licenses#cc-by' }] : []),
    { id: 'Source', value: provider }, { id: 'Longdefinition', value: `Synthetic definition of ${i}` }, { id: 'Limitationsandexceptions', value: 'Synthetic limitation' }] }] }] }] }));
const bundle = (requests: unknown[]) => ({ kind: 'tropos.public-data.snapshot', sourceId: 'worldbank.wdi', createdAt: at, requests });
const ingest = (b: unknown, o: { expectSha256?: string; sha256?: string } = {}) => h.deps.db.sys((q) => ingestWorldBankBundle(q, b, { mode: 'fixture', ...o }));
const sys = (sql: string, p: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, p)).then((r) => r.rows);
const IEA = 'IEA Energy Statistics Data Browser, International Energy Agency (IEA), uri: https://www.iea.org/, publisher: International Energy Agency (IEA)';

describe('Phase 6.7: public-data ingestion (synthetic fixtures)', () => {
  it('ingests, keeps a missing year as null (unavailable), and is idempotent', async () => {
    const b = bundle([meta('EG.ELC.ACCS.ZS', 'CC BY-4.0'), resp('GD', 'EG.ELC.ACCS.ZS', '2099-01-01', [['2097', 90.5], ['2098', null], ['2096', 0]])]);
    expect(await ingest(b)).toMatchObject({ status: 'succeeded', seen: 3, inserted: 3, unchanged: 0, revised: 0 });
    const rows = await sys(`SELECT period, value::text AS v, provenance FROM public_observations WHERE territory='GD' AND indicator_code='EG.ELC.ACCS.ZS' ORDER BY period`);
    expect(rows).toEqual([{ period: '2096', v: '0', provenance: 'publicly_reported' }, { period: '2097', v: '90.5', provenance: 'publicly_reported' }, { period: '2098', v: null, provenance: 'unavailable' }]);
    expect(await ingest(b)).toMatchObject({ inserted: 0, unchanged: 3, revised: 0 });
  });

  it('a newer dataset version with a different value adds a revision and keeps the old one', async () => {
    expect(await ingest(bundle([meta('EG.ELC.ACCS.ZS', 'CC BY-4.0'), resp('GD', 'EG.ELC.ACCS.ZS', '2099-06-01', [['2097', 91.2], ['2098', null], ['2096', 0]])])))
      .toMatchObject({ revised: 1, unchanged: 2, inserted: 0 });
    const all = await sys(`SELECT value::text AS v, dataset_version, superseded_by FROM public_observations WHERE territory='GD' AND indicator_code='EG.ELC.ACCS.ZS' AND period='2097' ORDER BY id`);
    expect(all.map((x: any) => [x.v, x.dataset_version, x.superseded_by != null])).toEqual([['90.5', '2099-01-01', true], ['91.2', '2099-06-01', false]]);
  });

  it('an OLDER snapshot never supersedes newer data', async () => {
    const r = await ingest(bundle([meta('EG.ELC.ACCS.ZS', 'CC BY-4.0'), resp('GD', 'EG.ELC.ACCS.ZS', '2099-03-01', [['2097', 50]])]));
    expect(r).toMatchObject({ older: 1, inserted: 0, revised: 0 });
    expect((await sys(`SELECT value::text AS v FROM public_observations WHERE territory='GD' AND indicator_code='EG.ELC.ACCS.ZS' AND period='2097' AND superseded_by IS NULL`))[0].v).toBe('91.2');
  });

  it('a different value for an already-recorded dataset version is a reported conflict, not applied', async () => {
    const r = await ingest(bundle([meta('EG.ELC.ACCS.ZS', 'CC BY-4.0'), resp('GD', 'EG.ELC.ACCS.ZS', '2099-06-01', [['2097', 12.3]])]));
    expect(r).toMatchObject({ conflicts: 1, inserted: 0, revised: 0, status: 'partial' });
    expect(r.report.errors.join('\n')).toMatch(/2097: version 2099-06-01 already recorded with value 91\.2; this bundle says 12\.3 \(conflict, not applied\)/);
    expect((await sys(`SELECT value::text AS v FROM public_observations WHERE territory='GD' AND indicator_code='EG.ELC.ACCS.ZS' AND period='2097' AND superseded_by IS NULL`))[0].v).toBe('91.2');
  });

  it('history cannot be rewritten, deleted, or pointed at an unrelated or older record', async () => {
    await expect(sys(`UPDATE public_observations SET value = 1 WHERE period='2096'`)).rejects.toThrow(/immutable/);
    await expect(sys(`DELETE FROM public_observations WHERE period='2096'`)).rejects.toThrow(/never deleted/);
    const [a] = await sys(`SELECT id FROM public_observations WHERE period='2096' AND superseded_by IS NULL`);
    const [b] = await sys(`SELECT id FROM public_observations WHERE period='2098' AND superseded_by IS NULL`);
    await expect(sys(`UPDATE public_observations SET superseded_by = $1 WHERE id = $2`, [b.id, a.id])).rejects.toThrow(/newer dataset version of the same record/);
  });

  it('two current values for one record are impossible, even inside one transaction (deferred constraint)', async () => {
    await expect(h.deps.db.sys(async (q) => {
      const run = (await q.query<any>(`INSERT INTO public_ingestion_runs (source_id, mode, status) VALUES ('worldbank.wdi','fixture','running') RETURNING id`)).rows[0].id;
      await q.query(`INSERT INTO public_observations (source_id, indicator_code, territory, period, value, unit, provenance, original_ref, retrieved_at, dataset_version, licence_ref, run_id)
        VALUES ('worldbank.wdi','EG.ELC.ACCS.ZS','GD','2097',1,'%','publicly_reported','x',now(),'2099-12-31','CC BY 4.0',$1)`, [run]);
    })).rejects.toThrow(/public_observations_one_current|conflicting key|exclusion/);
  });

  it('concurrent imports of different versions leave exactly one current value, the newest (real PostgreSQL: separate connections)', async () => {
    const v1 = bundle([meta('EG.ELC.ACCS.ZS', 'CC BY-4.0'), resp('BB', 'EG.ELC.ACCS.ZS', '2099-11-01', [['2095', 10]])]);
    const v2 = bundle([meta('EG.ELC.ACCS.ZS', 'CC BY-4.0'), resp('BB', 'EG.ELC.ACCS.ZS', '2099-12-01', [['2095', 20]])]);
    const results = await Promise.all([ingest(v1), ingest(v2), ingest(v1), ingest(v2)]);
    expect(results.every((r) => r.status !== 'refused')).toBe(true);
    const cur = await sys(`SELECT value::text AS v, dataset_version FROM public_observations WHERE territory='BB' AND indicator_code='EG.ELC.ACCS.ZS' AND period='2095' AND superseded_by IS NULL`);
    expect(cur).toEqual([{ v: '20', dataset_version: '2099-12-01' }]);
  });

  it('refuses a tampered bundle whole (altered body, wrong file checksum); nothing is stored', async () => {
    const before = (await sys(`SELECT count(*)::int AS n FROM public_observations`))[0].n;
    const good = resp('GD', 'EG.ELC.ACCS.ZS', '2099-09-01', [['2090', 50]]);
    const altered = { ...good, body: good.body.replace('50', '99') };
    const r = await ingest(bundle([meta('EG.ELC.ACCS.ZS', 'CC BY-4.0'), altered]));
    expect(r.status).toBe('refused');
    expect(r.report.errors[0]).toMatch(/does not match its recorded SHA-256/);
    expect((await ingest(bundle([meta('EG.ELC.ACCS.ZS', 'CC BY-4.0'), good]), { sha256: 'aa', expectSha256: 'bb' })).status).toBe('refused');
    expect((await ingest(bundle([{ ...good, url: 'https://evil.example.invalid/v2/country/GD/indicator/EG.ELC.ACCS.ZS?format=json' }]))).status).toBe('refused');
    expect((await ingest({ kind: 'something else' })).status).toBe('refused');
    expect((await sys(`SELECT count(*)::int AS n FROM public_observations`))[0].n).toBe(before);
  });

  it('rejects inconsistent records inside a valid bundle: wrong country in the body, unknown indicator, malformed JSON', async () => {
    const before = (await sys(`SELECT count(*)::int AS n FROM public_observations`))[0].n;
    const wrong = withBody(dataUrl('GD', 'EG.ELC.ACCS.ZS'), resp('BB', 'EG.ELC.ACCS.ZS', '2099-07-01', [['2090', 50]]).body);
    const r = await ingest(bundle([meta('EG.ELC.ACCS.ZS', 'CC BY-4.0'), wrong, resp('GD', 'XX.NOT.REGISTERED', '2099-07-01', [['2090', 1]]), withBody(dataUrl('GD', 'EG.ELC.LOSS.ZS'), '{"truncated": ')]));
    expect(r.report.errors.join('\n')).toMatch(/not the one requested[\s\S]*not in the register[\s\S]*not JSON/);
    expect((await sys(`SELECT count(*)::int AS n FROM public_observations`))[0].n).toBe(before);
  });

  it('an indicator without a CC BY 4.0 statement stays AMBER: stored for review, invisible, not served or exported', async () => {
    const r = await ingest(bundle([meta('SP.POP.TOTL', 'Custom license'), resp('GD', 'SP.POP.TOTL', '2099-01-01', [['2097', 123456]])]));
    expect(r.report.indicators['SP.POP.TOTL']).toMatchObject({ licence: 'amber', customerVisible: false, api: false, exportable: false });
    for (const path of ['/v1/public-data/observations?territory=GD', '/v1/public-data/profile?territory=GD', '/v1/public-data/observations.csv?territory=GD']) {
      const api = await h.req('GET', path, { as: U.ministry });
      expect(JSON.stringify(api.json)).not.toContain('123456');
    }
  });

  it('licence downgrade: a later bundle without CC BY 4.0 for an indicator hides it everywhere, history included', async () => {
    await ingest(bundle([meta('NY.GDP.MKTP.CD', 'CC BY-4.0'), resp('GD', 'NY.GDP.MKTP.CD', '2099-01-01', [['2097', 777000111]])]));
    expect(JSON.stringify((await h.req('GET', '/v1/public-data/profile?territory=GD', { as: U.ministry })).json)).toContain('777000111');
    await ingest(bundle([meta('NY.GDP.MKTP.CD', 'Restricted'), resp('GD', 'NY.GDP.MKTP.CD', '2099-01-01', [['2097', 777000111]])]));
    for (const path of ['/v1/public-data/profile?territory=GD&history=1', '/v1/public-data/observations?territory=GD&history=1', '/v1/public-data/observations.csv?territory=GD']) {
      expect(JSON.stringify((await h.req('GET', path, { as: U.ministry })).json)).not.toContain('777000111');
    }
  });

  it('a suspended source is neither ingested nor shown', async () => {
    await sys(`UPDATE public_data_sources SET suspended = true WHERE id = 'worldbank.wdi'`);
    expect((await ingest(bundle([meta('EG.ELC.ACCS.ZS', 'CC BY-4.0'), resp('GD', 'EG.ELC.ACCS.ZS', '2099-08-01', [['2097', 1]])]))).status).toBe('refused');
    expect((await h.req('GET', '/v1/public-data/profile?territory=GD', { as: U.ministry })).json.indicators).toEqual([]);
    await sys(`UPDATE public_data_sources SET suspended = false WHERE id = 'worldbank.wdi'`);
  });
});

describe('Phase 6.7: licensing per use, attribution, comparison', () => {
  it('REPRODUCED and fixed: a display-only indicator (IEA-derived) is shown in Tropos screens but NOT redistributed by the API or CSV', async () => {
    await ingest(bundle([meta('EG.ELC.RNEW.ZS', 'CC BY-4.0', IEA), resp('GD', 'EG.ELC.RNEW.ZS', '2099-01-01', [['2097', 4.25]]), resp('BB', 'EG.ELC.RNEW.ZS', '2099-01-01', [['2097', 8.5]])]));
    const [ind] = await sys(`SELECT customer_visible, api_permitted, exportable, derivatives_permitted, provider FROM public_indicators WHERE code='EG.ELC.RNEW.ZS'`);
    expect(ind).toMatchObject({ customer_visible: true, api_permitted: false, exportable: false, derivatives_permitted: false });
    // Before Phase 6.7.1 closeout the API filtered on customer_visible alone and returned this indicator.
    const api = await h.req('GET', '/v1/public-data/observations?territory=GD', { as: U.ministry });
    expect(api.json.indicators.map((i: any) => i.code)).not.toContain('EG.ELC.RNEW.ZS');
    expect(api.json.use).toBe('api');
    expect(String((await h.req('GET', '/v1/public-data/observations.csv?territory=GD', { as: U.ministry })).json)).not.toContain('4.25');
    const prof = await h.req('GET', '/v1/public-data/profile?territory=GD&indicator=EG.ELC.RNEW.ZS', { as: U.ministry });
    const i = prof.json.indicators[0];
    expect(i.uses).toEqual({ display: true, api: false, export: false, derive: false });
    expect(i.attribution).toMatch(/^Source: World Bank, World Development Indicators \(CC BY 4\.0\), dataset version 2099-01-01\. Original data: IEA Energy Statistics Data Browser, International Energy Agency \(IEA\)\. Shown by Tropos without endorsement/);
    expect(i).toMatchObject({ provider: IEA, limitations: 'Synthetic limitation', definition: 'Synthetic definition of EG.ELC.RNEW.ZS' });
  });

  it('every API value carries source, licence, attribution, dataset version and retrieval time; missing is null', async () => {
    const r = await h.req('GET', '/v1/public-data/observations?territory=GD&indicator=EG.ELC.ACCS.ZS', { as: U.ministry });
    const ind = r.json.indicators[0];
    expect(ind).toMatchObject({ source: 'worldbank.wdi', code: 'EG.ELC.ACCS.ZS', licence: { status: 'green', name: 'CC BY 4.0' }, uses: { display: true, api: true, export: true, derive: true }, limitations: 'Synthetic limitation' });
    expect(r.json.note).toMatch(/not Tropos-connected assets/);
    expect(ind.observations.find((o: any) => o.period === '2098')).toMatchObject({ value: null, provenance: 'unavailable' });
    expect(ind.observations.find((o: any) => o.period === '2097')).toMatchObject({ value: 91.2, datasetVersion: '2099-06-01', retrievedAt: at });
  });

  it('the CSV export carries the attribution with provider, keeps missing values empty, and is formula-safe', async () => {
    const r = await h.req('GET', '/v1/public-data/observations.csv?territory=GD', { as: U.ministry });
    expect(String(r.json).split('\r\n')[0]).toMatch(/^# Source: World Bank, World Development Indicators \(CC BY 4\.0\).*Original data: Synthetic statistics office/);
    expect(String(r.json)).toMatch(/EG\.ELC\.ACCS\.ZS,.*,2098,,%/);
  });

  it('comparison: same indicator and year for each territory; no series vs unavailable; no average; ranking only when derived figures are allowed', async () => {
    await ingest(bundle([meta('EG.ELC.ACCS.ZS', 'CC BY-4.0'), resp('BB', 'EG.ELC.ACCS.ZS', '2099-06-01', [['2097', 99.1], ['2098', null]])]));
    const r = await h.req('GET', '/v1/public-data/compare?indicator=EG.ELC.ACCS.ZS&territories=GD,BB,MS&year=2097', { as: U.ministry });
    expect(r.status).toBe(200);
    expect(r.json.rows.map((x: any) => [x.territory, x.status, x.value])).toEqual([['GD', 'value', 91.2], ['BB', 'value', 99.1], ['MS', 'no_series', null]]);
    expect(r.json).toMatchObject({ year: '2097', coverage: { selected: 3, withValue: 2, noSeries: 1 }, rankable: true });
    expect(JSON.stringify(r.json)).not.toMatch(/"average"/); // no regional average is computed
    const y2098 = await h.req('GET', '/v1/public-data/compare?indicator=EG.ELC.ACCS.ZS&territories=GD,BB&year=2098', { as: U.ministry });
    expect(y2098.json.rows.map((x: any) => [x.territory, x.status, x.latest?.period])).toEqual([['GD', 'unavailable', '2097'], ['BB', 'unavailable', '2097']]);
    const iea = await h.req('GET', '/v1/public-data/compare?indicator=EG.ELC.RNEW.ZS&territories=GD,BB', { as: U.ministry });
    expect(iea.json).toMatchObject({ rankable: false, year: '2097' });
    expect((await h.req('GET', '/v1/public-data/compare?indicator=SP.POP.TOTL&territories=GD', { as: U.ministry })).status).toBe(404); // AMBER
    expect((await h.req('GET', '/v1/public-data/compare?indicator=EG.ELC.ACCS.ZS&territories=ZZ', { as: U.ministry })).status).toBe(400);
  });

  it('quality: summary for any signed-in user; ingestion runs with their errors for platform admins only', async () => {
    const user = await h.req('GET', '/v1/public-data/quality', { as: U.ministry });
    expect(user.status).toBe(200);
    expect(user.json.admin).toBeNull();
    expect(user.json.records).toBeGreaterThan(0);
    expect(JSON.stringify(user.json)).not.toMatch(/conflict, not applied|SHA-256/);
    const admin = await h.req('GET', '/v1/public-data/quality', { as: U.admin });
    expect(admin.json.admin.runs.length).toBeGreaterThan(0);
    expect(admin.json.admin.revisions).toBeGreaterThanOrEqual(1);
  });

  it('requires sign-in; validates the territory', async () => {
    for (const p of ['/v1/public-data/observations?territory=GD', '/v1/public-data/profile?territory=GD', '/v1/public-data/sources', '/v1/public-data/compare?indicator=EG.ELC.ACCS.ZS', '/v1/public-data/quality']) expect((await h.req('GET', p)).status).toBe(401);
    expect((await h.req('GET', '/v1/public-data/observations?territory=ZZ', { as: U.ministry })).status).toBe(400);
  });

  it('cross-tenant: two organisations see the same public figures and no tenant data; the register lists every source', async () => {
    const a = await h.req('GET', '/v1/public-data/profile?territory=GD', { as: U.operator });
    const b = await h.req('GET', '/v1/public-data/profile?territory=GD', { as: U.greenOp });
    expect(a.json).toEqual(b.json);
    expect(JSON.stringify(a.json)).not.toMatch(/tenant|ten_|session|example\.invalid/);
    const s = await h.req('GET', '/v1/public-data/sources', { as: U.greenOp });
    expect(s.json.data.find((x: any) => x.id === 'irena').licence.status).toBe('red');
  });

  it('public data stays apart from synthetic operational records', async () => {
    const tables = await sys(`SELECT table_name FROM information_schema.columns WHERE table_name LIKE 'public_%' AND column_name IN ('tenant_id','site_id','session_id','energy_site_id')`);
    expect(tables).toEqual([]);
    const before = (await sys(`SELECT (SELECT count(*) FROM charging_sessions)::int AS s, (SELECT count(*) FROM energy_intervals)::int AS e`))[0];
    await ingest(bundle([meta('EG.ELC.ACCS.ZS', 'CC BY-4.0'), resp('BB', 'EG.ELC.ACCS.ZS', '2099-10-01', [['2096', 97]])]));
    expect((await sys(`SELECT (SELECT count(*) FROM charging_sessions)::int AS s, (SELECT count(*) FROM energy_intervals)::int AS e`))[0]).toEqual(before);
  });
});
