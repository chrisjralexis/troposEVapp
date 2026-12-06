// Public reference data (Phase 6.7): read-only API over the public_* tables (migration 0037).
//
// - Signed-in users only; the data is the same for every organisation (not tenant data).
// - Observations are read as the application role, so row-level security returns only indicators whose licence
//   allows display (customer_visible). The licence is checked again here for exports (exportable), so a CSV never
//   contains an indicator that may be shown but not redistributed.
// - Every value carries its source, attribution, licence, dataset version and retrieval time; a missing value is
//   null with provenance 'unavailable' (rendered "—"), never 0.
// - Public figures are reference statistics, not activity on Tropos-connected assets: responses say so.
import type { Hono } from 'hono';
import { attributionLine, CARIBBEAN_TERRITORIES, csvCell, membershipVerified, PUBLIC_SOURCES, sourceById, WB_INDICATORS } from '@tropos/shared';
import type { Deps, Env } from './common';
import { iso, requireAuth } from './common';
import { ctxFor } from '../auth/principal';
import { ApiError } from '../http/errors';

type Row = Record<string, unknown>;
const NOTE = 'Public reference statistics from the cited source. They describe the country, not Tropos-connected assets, and are not independently verified by Tropos.';

const obsDto = (r: Row) => ({
  territory: r.territory, indicator: r.indicator_code, period: r.period, value: r.value == null ? null : Number(r.value), unit: r.unit,
  provenance: r.provenance, datasetVersion: r.dataset_version, retrievedAt: iso(r.retrieved_at), originalRef: r.original_ref, qualityFlags: r.quality_flags ?? [],
  superseded: r.superseded_by != null,
});

export function registerPublicData(app: Hono<Env>, deps: Deps) {
  /** The source register: what each source is, its licence status and why. Describes sources; returns no data values.
   *  The code register (packages/shared) is the source of truth; the database adds runtime state (last ingestion,
   *  suspension, per-indicator licence evidence), so the register is complete even before any ingestion. */
  app.get('/v1/public-data/sources', async (c) => {
    const p = requireAuth(c);
    const { rows, ind } = await deps.db.tx(ctxFor(p), async (q) => ({
      rows: (await q.query<Row>('SELECT id, last_ingested_at, suspended FROM public_data_sources')).rows,
      ind: (await q.query<Row>('SELECT * FROM public_indicators ORDER BY source_id, code')).rows,
    }));
    return c.json({
      data: PUBLIC_SOURCES.map((s) => {
        const db = rows.find((r) => r.id === s.id);
        const dbInd = ind.filter((i) => i.source_id === s.id);
        const indicators = s.id === 'worldbank.wdi'
          ? WB_INDICATORS.map((w) => { const i = dbInd.find((x) => x.code === w.code); return { code: w.code, name: w.name, unit: w.unit, licenceStatus: i?.licence_status ?? s.status, licenceEvidence: i?.licence_evidence ?? 'no indicator metadata reviewed yet', customerVisible: !!i?.customer_visible, exportable: !!i?.exportable }; })
          : [];
        return {
          id: s.id, publisher: s.publisher, datasetName: s.datasetName, originalUrl: s.originalUrl, accessUrl: s.accessUrl,
          licence: { status: s.status, name: s.licenceName, url: s.licenceUrl, commercialReuse: s.commercialReuse, redistribution: s.redistribution, storageCaching: s.storageCaching, derivatives: s.derivatives, attribution: s.attribution, thirdPartyRestrictions: s.thirdPartyRestrictions },
          coverage: { geographic: s.geographicCoverage, temporal: s.temporalCoverage }, updateFrequency: s.updateFrequency,
          lastIngestedAt: iso(db?.last_ingested_at), lastLicenceReview: s.lastLicenceReview, verification: s.verification, qualityLimitations: s.qualityLimitations,
          reviewer: s.reviewer, suspended: !!db?.suspended, integration: s.integration, note: s.note, indicators,
        };
      }),
      territories: CARIBBEAN_TERRITORIES, membershipVerified,
    });
  });

  /** Observations for one territory (current values; `history=1` adds superseded versions). */
  app.get('/v1/public-data/observations', async (c) => {
    const p = requireAuth(c);
    const territory = (c.req.query('territory') ?? '').toUpperCase();
    if (!CARIBBEAN_TERRITORIES.some((t) => t.iso2 === territory)) throw new ApiError('bad_request', 'territory must be a supported ISO 3166-1 alpha-2 code');
    const indicator = c.req.query('indicator');
    const history = c.req.query('history') === '1';
    const { obs, ind } = await deps.db.tx(ctxFor(p), async (q) => ({
      obs: (await q.query<Row>(
        `SELECT * FROM public_observations WHERE territory=$1 AND ($2::text IS NULL OR indicator_code=$2) AND ($3 OR superseded_by IS NULL)
         ORDER BY indicator_code, period, id`, [territory, indicator ?? null, history])).rows,
      ind: (await q.query<Row>(`SELECT i.*, s.publisher, s.attribution FROM public_indicators i JOIN public_data_sources s ON s.id = i.source_id WHERE i.customer_visible AND NOT s.suspended ORDER BY i.code`)).rows,
    }));
    return c.json({
      territory, note: NOTE,
      indicators: ind.filter((i) => !indicator || i.code === indicator).map((i) => {
        const src = sourceById(String(i.source_id));
        return {
          source: i.source_id, code: i.code, name: i.name, unit: i.unit, decimals: i.decimals ?? null,
          licence: { status: i.licence_status, name: i.licence_name ?? null, url: i.licence_url ?? null, evidence: i.licence_evidence ?? null },
          attribution: src ? attributionLine(src, String(i.publisher)) : String(i.attribution ?? i.publisher), exportable: !!i.exportable,
          observations: obs.filter((o) => o.indicator_code === i.code && o.source_id === i.source_id).map(obsDto),
        };
      }),
    });
  });

  /** CSV of exportable indicators for one territory, with the attribution and licence in the file. */
  app.get('/v1/public-data/observations.csv', async (c) => {
    const p = requireAuth(c);
    const territory = (c.req.query('territory') ?? '').toUpperCase();
    if (!CARIBBEAN_TERRITORIES.some((t) => t.iso2 === territory)) throw new ApiError('bad_request', 'territory must be a supported ISO 3166-1 alpha-2 code');
    const rows = (await deps.db.tx(ctxFor(p), (q) => q.query<Row>(
      `SELECT o.*, i.name, i.licence_name, s.attribution, s.publisher FROM public_observations o
       JOIN public_indicators i ON i.source_id = o.source_id AND i.code = o.indicator_code JOIN public_data_sources s ON s.id = o.source_id
       WHERE o.territory=$1 AND o.superseded_by IS NULL AND i.exportable AND NOT s.suspended ORDER BY o.indicator_code, o.period`, [territory]))).rows;
    const attributions = [...new Set(rows.map((r) => String(r.attribution ?? r.publisher)))];
    // Comment lines are fixed register text (not user input), written as-is; data cells go through csvCell.
    const comments = [...attributions.map((a) => `# ${a.replace(/[\r\n]/g, ' ')}`), '# Public reference statistics; not Tropos-connected activity. Empty value = not published by the source (not zero).'];
    const lines = [
      ['territory', 'indicator_code', 'indicator', 'period', 'value', 'unit', 'provenance', 'dataset_version', 'retrieved_at', 'licence', 'source_url'],
      ...rows.map((r) => [r.territory, r.indicator_code, r.name, r.period, r.value == null ? '' : String(r.value), r.unit, r.provenance, r.dataset_version, iso(r.retrieved_at), r.licence_name, r.original_ref]),
    ];
    c.header('content-type', 'text/csv; charset=utf-8');
    c.header('content-disposition', `attachment; filename="tropos-public-${territory}.csv"`);
    return c.body([...comments, ...lines.map((l) => l.map(csvCell).join(','))].join('\r\n'));
  });
}
