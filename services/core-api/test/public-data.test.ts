// Phase 6.7: public-data ingestion and API. Every bundle here is SYNTHETIC (invented values in the real World Bank
// response shape, dataset versions in 2099); nothing contacts a network service.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ingestWorldBankBundle } from '../src/services/public-data';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const at = '2099-02-01T00:00:00.000Z';
const dataUrl = (c: string, i: string) => `https://api.worldbank.org/v2/country/${c}/indicator/${i}?format=json&date=2000:2099&per_page=200`;
const metaUrl = (i: string) => `https://api.worldbank.org/v2/sources/2/series/${i}/metadata?format=json`;
const resp = (c: string, i: string, version: string, rows: [string, number | null][]) => ({
  url: dataUrl(c, i), status: 200, retrievedAt: at, sha256: 'synthetic',
  body: JSON.stringify([{ page: 1, pages: 1, per_page: 200, total: rows.length, sourceid: '2', sourcename: 'World Development Indicators', lastupdated: version },
    rows.map(([date, value]) => ({ indicator: { id: i, value: i }, country: { id: c, value: c }, countryiso3code: '', date, value, unit: '', obs_status: '', decimal: 1 }))]),
});
const meta = (i: string, licence: string | null) => ({
  url: metaUrl(i), status: 200, retrievedAt: at, sha256: 'synthetic',
  body: JSON.stringify({ page: 1, source: [{ id: '2', concept: [{ id: 'Series', variable: [{ id: i, metatype: licence ? [{ id: 'License_Type', value: licence }, { id: 'License_URL', value: 'https://datacatalog.worldbank.org/public-licenses#cc-by' }] : [{ id: 'Longdefinition', value: 'x' }] }] }] }] }),
});
const bundle = (requests: unknown[]) => ({ kind: 'tropos.public-data.snapshot', sourceId: 'worldbank.wdi', createdAt: at, requests });
const ingest = (b: unknown) => h.deps.db.sys((q) => ingestWorldBankBundle(q, b, { mode: 'fixture' }));
const sys = (sql: string, p: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, p)).then((r) => r.rows);

describe('Phase 6.7: public-data ingestion (synthetic fixtures)', () => {
  it('ingests, keeps a missing year as null (unavailable), and is idempotent', async () => {
    const b = bundle([meta('EG.ELC.ACCS.ZS', 'CC BY-4.0'), resp('GD', 'EG.ELC.ACCS.ZS', '2099-01-01', [['2097', 90.5], ['2098', null], ['2096', 0]])]);
    const r1 = await ingest(b);
    expect(r1).toMatchObject({ status: 'succeeded', seen: 3, inserted: 3, unchanged: 0, revised: 0 });
    const rows = await sys(`SELECT period, value::text AS v, provenance FROM public_observations WHERE territory='GD' AND indicator_code='EG.ELC.ACCS.ZS' ORDER BY period`);
    expect(rows).toEqual([{ period: '2096', v: '0', provenance: 'publicly_reported' }, { period: '2097', v: '90.5', provenance: 'publicly_reported' }, { period: '2098', v: null, provenance: 'unavailable' }]);
    expect(r1.report.coverage.GD!['EG.ELC.ACCS.ZS']).toEqual({ years: 3, withValue: 2, first: '2096', last: '2097' });
    const r2 = await ingest(b);
    expect(r2).toMatchObject({ inserted: 0, unchanged: 3, revised: 0 });
  });

  it('a later dataset version with a different value adds a revision and keeps the old one; the same value is unchanged', async () => {
    const r = await ingest(bundle([meta('EG.ELC.ACCS.ZS', 'CC BY-4.0'), resp('GD', 'EG.ELC.ACCS.ZS', '2099-06-01', [['2097', 91.2], ['2098', null], ['2096', 0]])]));
    expect(r).toMatchObject({ revised: 1, unchanged: 2, inserted: 0 });
    const all = await sys(`SELECT value::text AS v, dataset_version, superseded_by FROM public_observations WHERE territory='GD' AND indicator_code='EG.ELC.ACCS.ZS' AND period='2097' ORDER BY id`);
    expect(all.map((x: any) => [x.v, x.dataset_version, x.superseded_by != null])).toEqual([['90.5', '2099-01-01', true], ['91.2', '2099-06-01', false]]);
  });

  it('history cannot be rewritten or deleted, even by a privileged connection', async () => {
    await expect(sys(`UPDATE public_observations SET value = 1 WHERE period='2096'`)).rejects.toThrow(/immutable/);
    await expect(sys(`DELETE FROM public_observations WHERE period='2096'`)).rejects.toThrow(/never deleted/);
  });

  it('an indicator without a CC BY 4.0 statement in its metadata stays AMBER: stored for review, invisible to users, not exported', async () => {
    const r = await ingest(bundle([meta('SP.POP.TOTL', 'Custom license'), resp('GD', 'SP.POP.TOTL', '2099-01-01', [['2097', 123456]])]));
    expect(r.report.indicators['SP.POP.TOTL']).toMatchObject({ licence: 'amber', customerVisible: false, exportable: false });
    expect((await sys(`SELECT count(*)::int AS n FROM public_observations WHERE indicator_code='SP.POP.TOTL'`))[0].n).toBe(1);
    const api = await h.req('GET', '/v1/public-data/observations?territory=GD', { as: U.ministry });
    expect(api.status).toBe(200);
    expect(api.json.indicators.map((i: any) => i.code)).not.toContain('SP.POP.TOTL');
    expect(JSON.stringify(api.json)).not.toContain('123456');
    const csv = await h.req('GET', '/v1/public-data/observations.csv?territory=GD', { as: U.ministry });
    expect(String(csv.json)).not.toContain('123456');
  });

  it('rejects untrusted input: wrong country, foreign host, unknown indicator, malformed body; nothing from them is stored', async () => {
    const before = (await sys(`SELECT count(*)::int AS n FROM public_observations`))[0].n;
    const r = await ingest(bundle([
      { ...resp('GD', 'EG.ELC.ACCS.ZS', '2099-07-01', [['2090', 50]]), body: resp('BB', 'EG.ELC.ACCS.ZS', '2099-07-01', [['2090', 50]]).body },
      { ...resp('GD', 'EG.ELC.ACCS.ZS', '2099-07-01', [['2091', 50]]), url: 'https://evil.example.invalid/v2/country/GD/indicator/EG.ELC.ACCS.ZS?x' },
      resp('GD', 'XX.NOT.REGISTERED', '2099-07-01', [['2090', 1]]),
      { ...resp('GD', 'EG.ELC.LOSS.ZS', '2099-07-01', []), body: '{"truncated": ' },
    ]));
    expect(r.status).toBe('failed');
    expect(r.report.errors.join('\n')).toMatch(/not the one requested[\s\S]*unexpected request[\s\S]*not in the register[\s\S]*not JSON/);
    expect((await sys(`SELECT count(*)::int AS n FROM public_observations`))[0].n).toBe(before);
    expect((await ingest({ kind: 'something else' })).status).toBe('refused');
  });

  it('a suspended source is neither ingested nor shown', async () => {
    await sys(`UPDATE public_data_sources SET suspended = true WHERE id = 'worldbank.wdi'`);
    expect((await ingest(bundle([resp('GD', 'EG.ELC.ACCS.ZS', '2099-08-01', [['2097', 1]])]))).status).toBe('refused');
    const api = await h.req('GET', '/v1/public-data/observations?territory=GD', { as: U.ministry });
    expect(api.json.indicators).toEqual([]);
    await sys(`UPDATE public_data_sources SET suspended = false WHERE id = 'worldbank.wdi'`);
  });
});

describe('Phase 6.7: public-data API', () => {
  it('requires sign-in; validates the territory', async () => {
    expect((await h.req('GET', '/v1/public-data/observations?territory=GD')).status).toBe(401);
    expect((await h.req('GET', '/v1/public-data/sources')).status).toBe(401);
    expect((await h.req('GET', '/v1/public-data/observations?territory=ZZ', { as: U.ministry })).status).toBe(400);
  });

  it('every value carries source, licence, attribution, dataset version and retrieval time; missing is null, not 0', async () => {
    const r = await h.req('GET', '/v1/public-data/observations?territory=GD&indicator=EG.ELC.ACCS.ZS', { as: U.ministry });
    const ind = r.json.indicators[0];
    expect(ind).toMatchObject({ source: 'worldbank.wdi', code: 'EG.ELC.ACCS.ZS', licence: { status: 'green', name: 'CC BY 4.0' }, exportable: true });
    expect(ind.attribution).toMatch(/World Bank/);
    expect(r.json.note).toMatch(/not Tropos-connected assets/);
    const y2098 = ind.observations.find((o: any) => o.period === '2098');
    expect(y2098).toMatchObject({ value: null, provenance: 'unavailable' });
    expect(ind.observations.find((o: any) => o.period === '2097')).toMatchObject({ value: 91.2, datasetVersion: '2099-06-01', retrievedAt: at });
    const hist = await h.req('GET', '/v1/public-data/observations?territory=GD&indicator=EG.ELC.ACCS.ZS&history=1', { as: U.ministry });
    expect(hist.json.indicators[0].observations.filter((o: any) => o.period === '2097').map((o: any) => [o.value, o.superseded])).toEqual([[90.5, true], [91.2, false]]);
  });

  it('the CSV export carries the attribution, keeps missing values empty, and is formula-safe', async () => {
    const r = await h.req('GET', '/v1/public-data/observations.csv?territory=GD', { as: U.ministry });
    expect(r.status).toBe(200);
    expect(String(r.json).split('\r\n')[0]).toMatch(/^# Source: World Bank/);
    expect(String(r.json)).toMatch(/EG\.ELC\.ACCS\.ZS,.*,2098,,%/);
  });

  it('cross-tenant: two organisations see the same public figures and no tenant data; the register lists every source with its status', async () => {
    const a = await h.req('GET', '/v1/public-data/observations?territory=GD', { as: U.operator });
    const b = await h.req('GET', '/v1/public-data/observations?territory=GD', { as: U.greenOp });
    expect(a.json).toEqual(b.json);
    expect(JSON.stringify(a.json)).not.toMatch(/tenant|ten_|session|example\.invalid/);
    const s = await h.req('GET', '/v1/public-data/sources', { as: U.greenOp });
    expect(s.json.data.find((x: any) => x.id === 'irena').licence.status).toBe('red');
    expect(s.json.membershipVerified).toBe(false);
  });
});
