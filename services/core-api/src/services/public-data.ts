// Public-data ingestion (Phase 6.7). Reads a snapshot bundle (scripts/public-data/fetch-worldbank.mts) and records
// it in the public_* tables (migration 0037).
//
// Guarantees:
// - Idempotent: re-ingesting the same bundle inserts nothing; the unique key is (source, indicator, territory,
//   boundary, period, dataset version).
// - History kept: a later dataset version with a different value adds a row and marks the previous one superseded.
//   The same value in a later version is "unchanged" (the first version that published it is kept).
// - Untrusted input: the bundle and every response are validated; rejected records are counted and reported, and a
//   request for an indicator or host not in the register is refused.
// - Licence first: an indicator is stored only if the licence policy allows storage, and is visible to the
//   application only if it allows display (customer_visible). The licence evidence is recorded with the indicator.
// - Missing stays missing: a year the World Bank publishes without a value is stored as value NULL, provenance
//   'unavailable'.
// This module runs only from the CLI or seed (privileged path); requests never reach it.
import { allowedUse, isCcBy4, parseWbIndicator, PUBLIC_SOURCES, sourceById, territoryByIso2, wbLicenceFromMetadata, WB_INDICATORS, type LicenceTerms } from '@tropos/shared';
import type { Queryable } from '../db/db';

export interface SnapshotRequest { url: string; status: number; retrievedAt: string; sha256: string | null; body: string | null; error?: string }
export interface SnapshotBundle { kind: 'tropos.public-data.snapshot'; sourceId: string; createdAt: string; requests: SnapshotRequest[] }

export interface IngestResult { runId: number; status: 'succeeded' | 'partial' | 'failed' | 'refused'; seen: number; inserted: number; unchanged: number; revised: number; rejected: number; report: IngestReport }
export interface IngestReport {
  errors: string[];
  indicators: Record<string, { licence: string; evidence: string; customerVisible: boolean; exportable: boolean }>;
  coverage: Record<string, Record<string, { years: number; withValue: number; first: string | null; last: string | null }>>; // territory → indicator
}

/** Copy the code register into the database (sources and the World Bank indicators). Licence evidence already
 *  recorded for an indicator is kept; the source row always follows the code. */
export async function syncRegister(q: Queryable) {
  for (const s of PUBLIC_SOURCES) {
    await q.query(
      `INSERT INTO public_data_sources (id, publisher, dataset_name, original_url, access_url, licence_name, licence_url, licence_status,
         commercial_reuse, redistribution, storage_caching, derivatives, attribution, third_party_restrictions, geographic_coverage,
         temporal_coverage, update_frequency, last_licence_review, verification, quality_limitations, reviewer, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21, now())
       ON CONFLICT (id) DO UPDATE SET publisher=EXCLUDED.publisher, dataset_name=EXCLUDED.dataset_name, original_url=EXCLUDED.original_url,
         access_url=EXCLUDED.access_url, licence_name=EXCLUDED.licence_name, licence_url=EXCLUDED.licence_url, licence_status=EXCLUDED.licence_status,
         commercial_reuse=EXCLUDED.commercial_reuse, redistribution=EXCLUDED.redistribution, storage_caching=EXCLUDED.storage_caching,
         derivatives=EXCLUDED.derivatives, attribution=EXCLUDED.attribution, third_party_restrictions=EXCLUDED.third_party_restrictions,
         geographic_coverage=EXCLUDED.geographic_coverage, temporal_coverage=EXCLUDED.temporal_coverage, update_frequency=EXCLUDED.update_frequency,
         last_licence_review=EXCLUDED.last_licence_review, verification=EXCLUDED.verification, quality_limitations=EXCLUDED.quality_limitations,
         reviewer=EXCLUDED.reviewer, updated_at=now()`,
      [s.id, s.publisher, s.datasetName, s.originalUrl, s.accessUrl, s.licenceName, s.licenceUrl, s.status, s.commercialReuse, s.redistribution,
        s.storageCaching, s.derivatives, s.attribution, s.thirdPartyRestrictions, s.geographicCoverage, s.temporalCoverage, s.updateFrequency,
        s.lastLicenceReview, s.verification, s.qualityLimitations, s.reviewer]);
  }
  const wb = sourceById('worldbank.wdi')!;
  for (const i of WB_INDICATORS) {
    await q.query(
      `INSERT INTO public_indicators (source_id, code, name, unit, decimals, licence_status, licence_name, licence_url, licence_evidence)
       VALUES ('worldbank.wdi', $1, $2, $3, $4, $5, $6, $7, 'source-level licence (no indicator metadata reviewed yet)')
       ON CONFLICT (source_id, code) DO UPDATE SET name=EXCLUDED.name, unit=EXCLUDED.unit, decimals=EXCLUDED.decimals`,
      [i.code, i.name, i.unit, i.decimals, wb.status, wb.licenceName, wb.licenceUrl]);
  }
}

/** Licence terms for one World Bank indicator: GREEN with CC BY 4.0 conditions only when its own metadata says so. */
export function wbIndicatorTerms(metaLicence: { type: string; url: string | null } | null): { terms: LicenceTerms; evidence: string } {
  const src = sourceById('worldbank.wdi')!;
  if (metaLicence && isCcBy4(metaLicence.type)) {
    return {
      terms: { ...src, status: 'green', licenceName: 'CC BY 4.0', licenceUrl: metaLicence.url ?? src.licenceUrl, commercialReuse: 'conditional', redistribution: 'conditional', storageCaching: 'permitted', derivatives: 'conditional' },
      evidence: `indicator metadata states License_Type "${metaLicence.type}"${metaLicence.url ? ` (${metaLicence.url})` : ''}`,
    };
  }
  return { terms: src, evidence: metaLicence ? `indicator metadata states "${metaLicence.type}" (not CC BY 4.0): kept ${src.status.toUpperCase()}` : `no licence in the indicator metadata: kept ${src.status.toUpperCase()}` };
}

const WB_DATA_URL = /^https:\/\/api\.worldbank\.org\/v2\/country\/([A-Z]{2})\/indicator\/([A-Z0-9.]+)\?/;
const WB_META_URL = /^https:\/\/api\.worldbank\.org\/v2\/sources\/2\/series\/([A-Z0-9.]+)\/metadata\?/;

export async function ingestWorldBankBundle(q: Queryable, bundle: unknown, opts: { mode: 'live' | 'snapshot' | 'fixture'; sha256?: string }): Promise<IngestResult> {
  const report: IngestReport = { errors: [], indicators: {}, coverage: {} };
  const counts = { seen: 0, inserted: 0, unchanged: 0, revised: 0, rejected: 0 };
  const b = bundle as Partial<SnapshotBundle>;
  const src = sourceById('worldbank.wdi')!;
  const refuse = async (why: string) => {
    report.errors.push(why);
    const r = await q.query<{ id: number }>(`INSERT INTO public_ingestion_runs (source_id, mode, snapshot_sha256, status, finished_at, report) VALUES ('worldbank.wdi', $1, $2, 'refused', now(), $3) RETURNING id`, [opts.mode, opts.sha256 ?? null, JSON.stringify(report)]);
    return { runId: Number(r.rows[0]!.id), status: 'refused' as const, ...counts, report };
  };
  await syncRegister(q);
  if (b?.kind !== 'tropos.public-data.snapshot' || b.sourceId !== src.id || !Array.isArray(b.requests)) return refuse('not a World Bank snapshot bundle');
  const suspended = (await q.query<{ suspended: boolean }>(`SELECT suspended FROM public_data_sources WHERE id = $1`, [src.id])).rows[0]?.suspended;
  if (suspended) return refuse('source is suspended');
  const run = Number((await q.query<{ id: number }>(`INSERT INTO public_ingestion_runs (source_id, mode, snapshot_sha256, status) VALUES ('worldbank.wdi', $1, $2, 'running') RETURNING id`, [opts.mode, opts.sha256 ?? null])).rows[0]!.id);
  const known = new Set(WB_INDICATORS.map((i) => i.code));
  const unitOf = new Map(WB_INDICATORS.map((i) => [i.code, i.unit]));

  // 1) Licence per indicator, from the metadata responses in the bundle.
  const termsByIndicator = new Map<string, ReturnType<typeof wbIndicatorTerms>>();
  for (const r of b.requests) {
    const m = WB_META_URL.exec(r?.url ?? '');
    if (!m || !known.has(m[1]!)) continue;
    let body: unknown = null;
    try { body = r.status === 200 && r.body ? JSON.parse(r.body) : null; } catch { report.errors.push(`${m[1]} metadata: not JSON`); }
    termsByIndicator.set(m[1]!, wbIndicatorTerms(body ? wbLicenceFromMetadata(body, m[1]!) : null));
  }
  // An indicator's licence changes only when this bundle carries its metadata; otherwise the status recorded by an
  // earlier run (with its evidence) stands, so a partial snapshot never erases evidence.
  for (const code of known) {
    if (!termsByIndicator.has(code)) {
      const cur = (await q.query<{ licence_status: string; licence_name: string | null; licence_url: string | null }>(`SELECT licence_status, licence_name, licence_url FROM public_indicators WHERE source_id=$1 AND code=$2`, [src.id, code])).rows[0];
      termsByIndicator.set(code, cur?.licence_status === 'green' && cur.licence_name === 'CC BY 4.0'
        ? wbIndicatorTerms({ type: 'CC BY 4.0', url: cur.licence_url })
        : wbIndicatorTerms(null));
      continue;
    }
    const t = termsByIndicator.get(code)!;
    const visible = allowedUse(t.terms, 'display').allowed, exportable = allowedUse(t.terms, 'export').allowed;
    await q.query(`UPDATE public_indicators SET licence_status=$3, licence_name=$4, licence_url=$5, licence_evidence=$6, customer_visible=$7, exportable=$8 WHERE source_id=$1 AND code=$2`,
      [src.id, code, t.terms.status, t.terms.licenceName, t.terms.licenceUrl, `${t.evidence}; run ${run}`, visible, exportable]);
    report.indicators[code] = { licence: t.terms.status, evidence: t.evidence, customerVisible: visible, exportable };
  }

  // 2) Observations.
  for (const r of b.requests) {
    const url = typeof r?.url === 'string' ? r.url : '';
    if (WB_META_URL.test(url)) continue;
    const m = WB_DATA_URL.exec(url);
    if (!m) { report.errors.push(`unexpected request in bundle: ${url.slice(0, 120)}`); counts.rejected++; continue; }
    const [, country, code] = m as unknown as [string, string, string];
    if (!known.has(code) || !territoryByIso2(country)) { report.errors.push(`${code} for ${country}: not in the register`); counts.rejected++; continue; }
    if (r.status !== 200 || !r.body) { report.errors.push(`${code} ${country}: HTTP ${r.status}${r.error ? ` (${r.error})` : ''}`); continue; }
    const terms = termsByIndicator.get(code)!.terms;
    if (!allowedUse(terms, 'store').allowed) { report.errors.push(`${code}: storage not permitted by its licence; not stored`); continue; }
    let body: unknown;
    try { body = JSON.parse(r.body); } catch { report.errors.push(`${code} ${country}: response is not JSON`); counts.rejected++; continue; }
    const p = parseWbIndicator(body, { indicator: code, country });
    for (const e of p.errors) report.errors.push(`${code} ${country}: ${e}`);
    counts.rejected += p.errors.length;
    if (!p.lastUpdated) continue;
    const cov = ((report.coverage[country] ??= {})[code] ??= { years: 0, withValue: 0, first: null, last: null });
    for (const row of p.rows) {
      counts.seen++;
      cov.years++;
      if (row.value !== null) { cov.withValue++; cov.first = !cov.first || row.period < cov.first ? row.period : cov.first; cov.last = !cov.last || row.period > cov.last ? row.period : cov.last; }
      const flags = [row.obsStatus ? `obs_status:${row.obsStatus}` : null].filter(Boolean) as string[];
      const cur = (await q.query<{ id: number; value: string | null }>(
        `SELECT id, value::text AS value FROM public_observations WHERE source_id=$1 AND indicator_code=$2 AND territory=$3 AND boundary='national' AND period=$4 AND superseded_by IS NULL`,
        [src.id, code, country, row.period])).rows[0];
      const same = cur && (cur.value === null ? row.value === null : row.value !== null && Number(cur.value) === row.value);
      if (same) { counts.unchanged++; continue; }
      const ins = await q.query<{ id: number }>(
        `INSERT INTO public_observations (source_id, indicator_code, territory, period, value, unit, provenance, original_ref, publication_date, retrieved_at, method_version, quality_flags, dataset_version, licence_ref, run_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         ON CONFLICT (source_id, indicator_code, territory, boundary, period, dataset_version) DO NOTHING RETURNING id`,
        [src.id, code, country, row.period, row.value, unitOf.get(code), row.value === null ? 'unavailable' : 'publicly_reported', url, p.lastUpdated, r.retrievedAt,
          `WDI ${p.lastUpdated}`, flags, p.lastUpdated, terms.licenceName ?? terms.status, run]);
      const newId = ins.rows[0]?.id;
      if (!newId) { counts.unchanged++; continue; } // same dataset version already recorded
      if (cur) { await q.query(`UPDATE public_observations SET superseded_by=$1 WHERE id=$2`, [newId, cur.id]); counts.revised++; }
      else counts.inserted++;
    }
  }
  const status = report.errors.length === 0 ? 'succeeded' : counts.seen > 0 ? 'partial' : 'failed';
  await q.query(`UPDATE public_ingestion_runs SET status=$2, finished_at=now(), seen=$3, inserted=$4, unchanged=$5, revised=$6, rejected=$7, report=$8 WHERE id=$1`,
    [run, status, counts.seen, counts.inserted, counts.unchanged, counts.revised, counts.rejected, JSON.stringify(report)]);
  if (counts.seen > 0) await q.query(`UPDATE public_data_sources SET last_ingested_at=now() WHERE id=$1`, [src.id]);
  return { runId: run, status, ...counts, report };
}
