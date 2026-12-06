// Phase 6.7: licence policy and World Bank parsing. All fixtures here are SYNTHETIC (invented values in the real
// response shape); no test contacts a network service.
import { describe, expect, it } from 'vitest';
import { allowedUse, isCcBy4, parseWbIndicator, PUBLIC_SOURCES, sourceById, wbLicenceFromMetadata, type LicenceTerms } from '../src/public-data';

const head = { page: 1, pages: 1, per_page: 100, total: 3, sourceid: '2', sourcename: 'World Development Indicators', lastupdated: '2099-01-31' };
const row = (date: string, value: unknown, over: Record<string, unknown> = {}) => ({ indicator: { id: 'EG.ELC.ACCS.ZS', value: 'Access to electricity' }, country: { id: 'GD', value: 'Grenada' }, countryiso3code: 'GRD', date, value, unit: '', obs_status: '', decimal: 1, ...over });
const expectGd = { indicator: 'EG.ELC.ACCS.ZS', country: 'GD' };

const green: LicenceTerms = { status: 'green', licenceName: 'CC BY 4.0', licenceUrl: 'x', commercialReuse: 'conditional', redistribution: 'conditional', storageCaching: 'permitted', derivatives: 'conditional', attribution: 'Source: X', thirdPartyRestrictions: null };

describe('licence policy', () => {
  it('AMBER (including unknown terms) never leaves Tropos: no display, API, export or committed file', () => {
    const amber = { ...green, status: 'amber' as const };
    for (const use of ['display', 'api', 'export', 'commit'] as const) expect(allowedUse(amber, use).allowed).toBe(false);
    expect(allowedUse(amber, 'store').allowed).toBe(true); // internal licence review only
    expect(allowedUse({ ...amber, storageCaching: 'unknown' }, 'store').allowed).toBe(false);
  });
  it('RED allows nothing, not even storage', () => {
    for (const use of ['store', 'display', 'api', 'export', 'commit'] as const) expect(allowedUse({ ...green, status: 'red' }, use).allowed).toBe(false);
  });
  it('GREEN still needs the specific permission for each use', () => {
    expect(allowedUse(green, 'export').allowed).toBe(true);
    expect(allowedUse({ ...green, redistribution: 'unknown' }, 'api').allowed).toBe(false);
    expect(allowedUse({ ...green, redistribution: 'unknown' }, 'display').allowed).toBe(true);
    expect(allowedUse({ ...green, commercialReuse: 'not_permitted' }, 'display').allowed).toBe(false);
    expect(allowedUse({ ...green, derivatives: 'unknown' }, 'export').allowed).toBe(true); // values as published
    expect(allowedUse({ ...green, derivatives: 'unknown' }, 'derive').allowed).toBe(false); // rankings, ratios, aggregates
    expect(allowedUse({ ...green, publicRepository: 'unknown' }, 'commit').allowed).toBe(false);
    expect(allowedUse({ ...green, publicRepository: 'unknown' }, 'export').allowed).toBe(true);
  });
  it('the register: every source has an explicit status; unknown terms are never GREEN; IRENA is RED for commercial use', () => {
    for (const s of PUBLIC_SOURCES) {
      expect(['green', 'amber', 'red']).toContain(s.status);
      if ([s.commercialReuse, s.redistribution, s.storageCaching].includes('unknown')) expect(s.status).not.toBe('green');
      expect(s.originalUrl).toMatch(/^https:\/\//);
    }
    expect(sourceById('irena')?.status).toBe('red');
    expect(sourceById('worldbank.wdi')?.status).toBe('amber'); // indicators are cleared one by one from their metadata
  });
});

describe('World Bank parsing (synthetic fixtures)', () => {
  it('reads values; a null value stays null (no value published), never 0', () => {
    const p = parseWbIndicator([head, [row('2003', 91.5), row('2002', null), row('2001', 0)]], expectGd);
    expect(p.errors).toEqual([]);
    expect(p.lastUpdated).toBe('2099-01-31');
    expect(p.rows.map((r) => [r.period, r.value])).toEqual([['2003', 91.5], ['2002', null], ['2001', 0]]);
  });
  it('rejects malformed data instead of guessing', () => {
    const p = parseWbIndicator([head, [row('2003', '91.5'), row('20x3', 1), row('2004', Number.NaN), { nonsense: true }]], expectGd);
    expect(p.rows).toEqual([]);
    expect(p.errors.join('\n')).toMatch(/value is not a number[\s\S]*not an annual year[\s\S]*value is not a number[\s\S]*malformed/);
  });
  it('rejects rows for another indicator or country (a wrong or tampered response)', () => {
    const p = parseWbIndicator([head, [row('2003', 1, { country: { id: 'BB', value: 'Barbados' } }), row('2003', 1, { indicator: { id: 'SP.POP.TOTL', value: 'x' } })]], expectGd);
    expect(p.rows).toEqual([]);
    expect(p.errors).toHaveLength(2);
  });
  it('flags duplicates, multiple pages and a missing dataset version; reports API errors', () => {
    expect(parseWbIndicator([head, [row('2003', 1), row('2003', 2)]], expectGd).errors).toContain('duplicate period 2003 in one response');
    expect(parseWbIndicator([{ ...head, pages: 3 }, [row('2003', 1)]], expectGd).errors[0]).toMatch(/3 pages/);
    expect(parseWbIndicator([{ ...head, lastupdated: 'yesterday' }, []], expectGd).errors[0]).toMatch(/lastupdated/);
    expect(parseWbIndicator([{ message: [{ id: '120', key: 'Invalid value', value: 'The provided parameter value is not valid' }] }], expectGd).errors[0]).toMatch(/API error: Invalid value/);
    expect(parseWbIndicator({ not: 'an array' }, expectGd).errors[0]).toMatch(/expected a JSON array/);
    expect(parseWbIndicator([{ ...head, total: 0 }, null], expectGd).errors).toEqual([]);
  });
  it('reads the licence from an indicator\'s metadata; only CC BY 4.0 counts', () => {
    const meta = { page: 1, source: [{ id: '2', concept: [{ id: 'Series', variable: [{ id: 'EG.ELC.ACCS.ZS', metatype: [{ id: 'License_Type', value: 'CC BY-4.0' }, { id: 'License_URL', value: 'https://datacatalog.worldbank.org/public-licenses#cc-by' }] }] }] }] };
    expect(wbLicenceFromMetadata(meta, 'EG.ELC.ACCS.ZS')).toEqual({ type: 'CC BY-4.0', url: 'https://datacatalog.worldbank.org/public-licenses#cc-by' });
    expect(wbLicenceFromMetadata(meta, 'SP.POP.TOTL')).toBeNull();
    expect(wbLicenceFromMetadata({}, 'X')).toBeNull();
    expect(isCcBy4('CC BY-4.0')).toBe(true);
    expect(isCcBy4('CC BY 4.0')).toBe(true);
    expect(isCcBy4('Custom license')).toBe(false);
    expect(isCcBy4('CC BY-NC 4.0')).toBe(false);
    expect(isCcBy4(null)).toBe(false);
  });
});

describe('snapshot integrity, per-indicator terms and the commit guard (synthetic bundles)', () => {
  // A stand-in hash (the validator takes the function as a parameter); tests only need it to be deterministic.
  const h = (x: string) => `h${x.length}:${[...x].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)}`;
  const at = '2099-02-01T00:00:00.000Z';
  const req = (url: string, body: string) => ({ url, status: 200, retrievedAt: at, sha256: h(body), body });
  const metaReq = (i: string, lic: string, provider = 'Synthetic provider') => req(`https://api.worldbank.org/v2/sources/2/series/${i}/metadata?format=json`,
    JSON.stringify({ source: [{ concept: [{ variable: [{ id: i, metatype: [{ id: 'License_Type', value: lic }, { id: 'License_URL', value: 'https://datacatalog.worldbank.org/public-licenses#cc-by' }, { id: 'Source', value: provider }, { id: 'Longdefinition', value: 'Synthetic definition' }] }] }] }] }));
  const dataReq = (i: string, c = 'GD') => req(`https://api.worldbank.org/v2/country/${c}/indicator/${i}?format=json&date=2000:2099&per_page=200`, JSON.stringify([{ page: 1, pages: 1, lastupdated: '2099-01-01' }, []]));
  const b = (requests: unknown[]) => ({ kind: 'tropos.public-data.snapshot', sourceId: 'worldbank.wdi', createdAt: at, requests });

  it('accepts a consistent bundle and lists what it contains', async () => {
    const { validateWbSnapshot } = await import('../src/public-data');
    const c = validateWbSnapshot(b([metaReq('A.B', 'CC BY-4.0'), dataReq('A.B'), dataReq('A.B', 'BB')]), h);
    expect(c).toMatchObject({ fatal: [], errors: [], indicators: ['A.B'], countries: ['BB', 'GD'], datasetVersions: ['2099-01-01'] });
  });
  it('refuses tampering: an altered body, a foreign host, a duplicated request, an odd path or timestamp', async () => {
    const { validateWbSnapshot } = await import('../src/public-data');
    const altered = { ...dataReq('A.B'), body: dataReq('A.B').body.replace('2099', '2098') };
    expect(validateWbSnapshot(b([metaReq('A.B', 'CC BY-4.0'), altered]), h).fatal[0]).toMatch(/does not match its recorded SHA-256/);
    expect(validateWbSnapshot(b([{ ...dataReq('A.B'), url: 'https://example.invalid/v2/country/GD/indicator/A.B?format=json' }]), h).fatal[0]).toMatch(/not the World Bank API/);
    expect(validateWbSnapshot(b([dataReq('A.B'), dataReq('A.B')]), h).fatal[0]).toMatch(/duplicated/);
    expect(validateWbSnapshot(b([req('https://api.worldbank.org/v2/other?format=json', '[]')]), h).fatal[0]).toMatch(/not a World Bank indicator/);
    expect(validateWbSnapshot(b([{ ...dataReq('A.B'), retrievedAt: '1999-01-01T00:00:00Z' }]), h).fatal[0]).toMatch(/retrieval window/);
    expect(validateWbSnapshot({ hello: 1 }, h).fatal).toContain('not a World Bank snapshot bundle');
  });
  it('flags missing metadata and truncation risks without refusing the whole bundle', async () => {
    const { validateWbSnapshot } = await import('../src/public-data');
    const c = validateWbSnapshot(b([dataReq('A.B'), req('https://api.worldbank.org/v2/country/GD/indicator/A.B?format=json', '[]')]), h);
    expect(c.fatal).toEqual([]);
    expect(c.errors.join('\n')).toMatch(/per_page missing[\s\S]*no metadata response/);
  });
  it('per-indicator terms: CC BY 4.0 → display/API/export/derive; IEA-derived → display only; no licence → AMBER; nothing → public repository', async () => {
    const { wbIndicatorTerms, allowedUse: use } = await import('../src/public-data');
    const plain = wbIndicatorTerms({ licenceType: 'CC BY-4.0', licenceUrl: null, provider: 'World Population Prospects, United Nations (UN)' }).terms;
    expect(['display', 'api', 'export', 'derive', 'commit'].map((u) => use(plain, u as any).allowed)).toEqual([true, true, true, true, false]);
    const iea = wbIndicatorTerms({ licenceType: 'CC BY-4.0', licenceUrl: null, provider: 'IEA Energy Statistics Data Browser, International Energy Agency (IEA)' });
    expect(['display', 'api', 'export', 'derive', 'commit'].map((u) => use(iea.terms, u as any).allowed)).toEqual([true, false, false, false, false]);
    expect(iea.evidence).toMatch(/provider IEA: display only/);
    expect(wbIndicatorTerms({ licenceType: 'Custom license', licenceUrl: null, provider: null }).terms.status).toBe('amber');
  });
  it('the commit guard refuses every World Bank bundle today (public-repository publication not cleared), and any tampered one', async () => {
    const { wbBundleCommitViolations } = await import('../src/public-data');
    expect(wbBundleCommitViolations(b([metaReq('A.B', 'CC BY-4.0'), dataReq('A.B')]), 'green', h)[0]).toMatch(/A\.B: publication in the public repository not cleared/);
    expect(wbBundleCommitViolations(b([metaReq('A.B', 'Custom'), dataReq('A.B')]), 'green', h)[0]).toMatch(/A\.B: licence status AMBER/);
    expect(wbBundleCommitViolations(b([]), 'red', h)[0]).toMatch(/red/);
    expect(wbBundleCommitViolations({ hello: 1 }, 'green', h)).toContain('not a World Bank snapshot bundle');
  });
});

describe('Experience Centre link (Phase 6.7)', () => {
  it('points at Operations /start.html: port 3000 locally, the default port on a Replit preview', async () => {
    const { experienceCentreUrl } = await import('../src/experience-centre');
    expect(experienceCentreUrl({ protocol: 'http:', hostname: '127.0.0.1' })).toBe('http://127.0.0.1:3000/start.html');
    expect(experienceCentreUrl({ protocol: 'https:', hostname: 'abc-00.worf.replit.dev' })).toBe('https://abc-00.worf.replit.dev/start.html');
  });
});
