// World Bank API v2 response parsing (Phase 6.7). Downloaded data is untrusted input: every field is checked, nothing
// is coerced, and a response that is not exactly the indicator and country asked for is rejected.
//
// Response shape (https://datahelpdesk.worldbank.org/knowledgebase/articles/898581):
//   [ { page, pages, per_page, total, sourceid, sourcename, lastupdated },
//     [ { indicator: {id, value}, country: {id, value}, countryiso3code, date: "2023", value: number|null,
//         unit, obs_status, decimal }, ... ] ]
// An error is a one-element array: [ { message: [ { id, key, value } ] } ].
// `value: null` means the World Bank publishes no value for that year. It is kept as "no value", never 0.

export interface WbRow {
  indicator: string;
  territory: string;     // ISO 3166-1 alpha-2, as the API's country.id
  iso3: string;
  period: string;        // YYYY
  value: number | null;  // null = no value published for that year
  obsStatus: string | null;
  decimals: number | null;
}
export interface WbParsed {
  lastUpdated: string | null;   // dataset version (YYYY-MM-DD)
  sourceName: string | null;
  rows: WbRow[];
  errors: string[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === 'string' ? v : null);

export function parseWbIndicator(body: unknown, expect: { indicator: string; country: string }): WbParsed {
  const out: WbParsed = { lastUpdated: null, sourceName: null, rows: [], errors: [] };
  if (!Array.isArray(body) || body.length === 0) { out.errors.push('not a World Bank v2 response (expected a JSON array)'); return out; }
  const head = body[0];
  if (isObj(head) && Array.isArray(head.message)) {
    out.errors.push(`World Bank API error: ${head.message.map((m) => (isObj(m) ? `${str(m.key) ?? ''} ${str(m.value) ?? ''}`.trim() : '?')).join('; ')}`);
    return out;
  }
  if (!isObj(head)) { out.errors.push('missing paging header'); return out; }
  const pages = Number(head.pages);
  if (Number.isFinite(pages) && pages > 1) out.errors.push(`response has ${pages} pages; request with a larger per_page (rows beyond page 1 would be missing)`);
  const lu = str(head.lastupdated);
  out.lastUpdated = lu && /^\d{4}-\d{2}-\d{2}$/.test(lu) ? lu : null;
  if (!out.lastUpdated) out.errors.push('missing or invalid "lastupdated" (dataset version)');
  out.sourceName = str(head.sourcename);
  const rows = body[1];
  if (rows === null || rows === undefined) return out; // a valid response with no data at all (total 0)
  if (!Array.isArray(rows)) { out.errors.push('data part is not an array'); return out; }
  rows.forEach((r, i) => {
    const at = `row ${i + 1}`;
    if (!isObj(r) || !isObj(r.indicator) || !isObj(r.country)) { out.errors.push(`${at}: malformed record`); return; }
    const ind = str(r.indicator.id), cty = str(r.country.id), iso3 = str(r.countryiso3code), date = str(r.date);
    if (ind !== expect.indicator) { out.errors.push(`${at}: indicator ${ind} is not the one requested (${expect.indicator})`); return; }
    if (cty !== expect.country) { out.errors.push(`${at}: country ${cty} is not the one requested (${expect.country})`); return; }
    if (!date || !/^\d{4}$/.test(date)) { out.errors.push(`${at}: period "${date}" is not an annual year`); return; }
    let value: number | null = null;
    if (r.value !== null) {
      if (typeof r.value !== 'number' || !Number.isFinite(r.value)) { out.errors.push(`${at}: value is not a number`); return; }
      value = r.value;
    }
    out.rows.push({ indicator: ind, territory: cty, iso3: iso3 ?? '', period: date, value, obsStatus: str(r.obs_status) || null, decimals: typeof r.decimal === 'number' ? r.decimal : null });
  });
  const seen = new Set<string>();
  for (const r of out.rows) { if (seen.has(r.period)) out.errors.push(`duplicate period ${r.period} in one response`); seen.add(r.period); }
  return out;
}

/**
 * The licence an indicator's own metadata states (World Bank API: /v2/sources/2/series/{code}/metadata).
 * Returns null when the metadata names no licence, which keeps the indicator AMBER.
 */
export function wbLicenceFromMetadata(body: unknown, code: string): { type: string; url: string | null } | null {
  const sources = isObj(body) && Array.isArray(body.source) ? body.source : Array.isArray(body) && isObj(body[0]) && Array.isArray((body[0] as any).source) ? (body[0] as any).source : null;
  if (!sources) return null;
  for (const s of sources) {
    for (const c of (isObj(s) && Array.isArray(s.concept) ? s.concept : [])) {
      for (const v of (isObj(c) && Array.isArray(c.variable) ? c.variable : [])) {
        if (!isObj(v) || str(v.id) !== code || !Array.isArray(v.metatype)) continue;
        const get = (re: RegExp) => { const m = (v.metatype as unknown[]).find((x) => isObj(x) && re.test(str(x.id) ?? '')); return isObj(m) ? str(m.value) : null; };
        const type = get(/^licen[cs]e[_ ]?type$/i);
        if (type) return { type: type.trim(), url: get(/^licen[cs]e[_ ]?url$/i) };
      }
    }
  }
  return null;
}

/** Only an explicit Creative Commons Attribution 4.0 statement makes an indicator GREEN. */
export const isCcBy4 = (licenceType: string | null | undefined) => !!licenceType && /^cc[\s-]?by[\s-]?4\.0$/i.test(licenceType.replace(/\s+/g, ' ').replace('BY-4.0', 'BY 4.0').trim());

/**
 * Why a World Bank snapshot bundle may NOT be committed to the (public) repository; empty = allowed.
 * A bundle must carry its own evidence: for every indicator it contains, that indicator's metadata response stating
 * CC BY 4.0. Anything else (other hosts, failed requests, indicators without evidence) blocks the commit.
 */
export function wbBundleCommitViolations(bundle: unknown, sourceStatus: 'green' | 'amber' | 'red' | null): string[] {
  const v: string[] = [];
  if (sourceStatus === 'red' || sourceStatus === null) v.push(`source status ${sourceStatus ?? 'unknown'}: no data files may be committed`);
  const b = bundle as { kind?: unknown; sourceId?: unknown; requests?: unknown };
  if (!isObj(b) || b.kind !== 'tropos.public-data.snapshot' || b.sourceId !== 'worldbank.wdi' || !Array.isArray(b.requests)) return [...v, 'not a World Bank snapshot bundle'];
  const cleared = new Set<string>();
  for (const r of b.requests as Record<string, unknown>[]) {
    const m = /^https:\/\/api\.worldbank\.org\/v2\/sources\/2\/series\/([A-Z0-9.]+)\/metadata\?/.exec(String(r?.url ?? ''));
    if (!m || r.status !== 200 || typeof r.body !== 'string') continue;
    try { if (isCcBy4(wbLicenceFromMetadata(JSON.parse(r.body), m[1]!)?.type)) cleared.add(m[1]!); } catch { /* unreadable metadata clears nothing */ }
  }
  for (const r of b.requests as Record<string, unknown>[]) {
    const url = String(r?.url ?? '');
    if (/\/metadata\?/.test(url) && url.startsWith('https://api.worldbank.org/')) continue;
    const m = /^https:\/\/api\.worldbank\.org\/v2\/country\/[A-Z]{2}\/indicator\/([A-Z0-9.]+)\?/.exec(url);
    if (!m) { v.push(`request outside the World Bank data API: ${url.slice(0, 80)}`); continue; }
    if (!cleared.has(m[1]!)) v.push(`${m[1]}: no CC BY 4.0 statement in this bundle's metadata for it`);
  }
  return [...new Set(v)];
}
