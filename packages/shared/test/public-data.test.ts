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
    expect(allowedUse({ ...green, derivatives: 'unknown' }, 'export').allowed).toBe(false);
    expect(allowedUse({ ...green, derivatives: 'unknown' }, 'commit').allowed).toBe(true);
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

describe('committed public data files (synthetic bundles)', () => {
  const metaReq = (i: string, lic: string) => ({ url: `https://api.worldbank.org/v2/sources/2/series/${i}/metadata?format=json`, status: 200, body: JSON.stringify({ source: [{ concept: [{ variable: [{ id: i, metatype: [{ id: 'License_Type', value: lic }] }] }] }] }) });
  const dataReq = (i: string) => ({ url: `https://api.worldbank.org/v2/country/GD/indicator/${i}?format=json`, status: 200, body: '[]' });
  const b = (requests: unknown[]) => ({ kind: 'tropos.public-data.snapshot', sourceId: 'worldbank.wdi', createdAt: 'x', requests });
  it('allows a bundle only when every indicator in it carries CC BY 4.0 evidence', async () => {
    const { wbBundleCommitViolations } = await import('../src/public-data');
    expect(wbBundleCommitViolations(b([metaReq('A.B', 'CC BY-4.0'), dataReq('A.B')]), 'green')).toEqual([]);
    expect(wbBundleCommitViolations(b([metaReq('A.B', 'Custom'), dataReq('A.B')]), 'green')[0]).toMatch(/A\.B: no CC BY 4\.0/);
    expect(wbBundleCommitViolations(b([dataReq('A.B')]), 'green')).toHaveLength(1);
    expect(wbBundleCommitViolations(b([metaReq('A.B', 'CC BY-4.0'), { url: 'https://example.invalid/x', status: 200, body: '' }]), 'green')[0]).toMatch(/outside/);
    expect(wbBundleCommitViolations(b([]), 'red')[0]).toMatch(/RED|red/);
    expect(wbBundleCommitViolations({ hello: 1 }, 'green')).toContain('not a World Bank snapshot bundle');
  });
});
