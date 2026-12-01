// Energy data onboarding without a manufacturer API: validated CSV import, and interval export with provenance.
//
// Import rules (docs/53-energy-data.md):
// • Columns: timestamp + any of generation/consumption/grid_import/grid_export/battery_charge/battery_discharge (kWh)
//   and poa_irradiation (kWh/m²). Interval energy, or cumulative registers (mode=cumulative) differenced per row.
// • Timestamps: ISO 8601 with an offset, or local time interpreted in the site's IANA time zone. Each row must
//   start on the interval boundary. Duplicate timestamps in a file are rejected; out-of-order rows are fine.
// • Empty cells are missing (NULL), never zero. Negative interval values are rejected. A cumulative register
//   that goes down is a meter reset/replacement: that interval is recorded as missing, not as a negative value.
// • 15-minute rows are stored as "reported" (customer/portal export). Hourly rows are split into four quarters
//   and stored as "calculated" — never presented as measured 15-minute data.
// • Existing intervals from a live connector ("measured") are never overwritten; earlier imports may be
//   corrected (counted and audited). A dry run returns the validation report without writing.
import type { Hono } from 'hono';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import type { Deps, Env } from './common';
import { audit, iso, num, queryParams, requireAuth } from './common';
import { hasPerm, siteAllowed, ctxFor } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';

type Row = Record<string, unknown>;
const METRICS = ['generation', 'consumption', 'grid_import', 'grid_export', 'battery_charge', 'battery_discharge'] as const;
type Metric = (typeof METRICS)[number];
const COLUMN: Record<Metric, string> = { generation: 'generation_kwh', consumption: 'consumption_kwh', grid_import: 'grid_import_kwh', grid_export: 'grid_export_kwh', battery_charge: 'battery_charge_kwh', battery_discharge: 'battery_discharge_kwh' };
export const MAX_IMPORT_ROWS = 100_000;

export interface ParsedInterval { start: number; values: Partial<Record<Metric, number | null>>; poa: number | null; source: 'reported' | 'calculated'; quality: 'good' | 'missing' }
export interface ImportReport { rows: number; intervals: number; firstInterval: string | null; lastInterval: string | null; errors: { line: number; message: string }[]; resets: number; missingCells: number; hourly: boolean }

/** Minimal RFC 4180 CSV parser (quoted fields, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const out: string[][] = []; let row: string[] = []; let f = ''; let q = false;
  const t = text.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]!;
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; continue; }
    if (ch === '"') q = true; else if (ch === ',') { row.push(f); f = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(f); out.push(row); row = []; f = ''; } else f += ch;
  }
  if (f.length || row.length) { row.push(f); out.push(row); }
  return out.filter((r) => r.some((x) => x.trim() !== ''));
}

/** Offset (minutes east of UTC) of an IANA zone at an instant. */
function zoneOffsetMin(zone: string, at: number): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(at));
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return Math.round((Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - at) / 60_000);
}
export function parseTimestamp(s: string, zone: string): number | null {
  const v = s.trim();
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(v)) { const t = Date.parse(v); return Number.isFinite(t) ? t : null; }
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const naive = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +(m[6] ?? 0));
  return naive - zoneOffsetMin(zone, naive) * 60_000; // local wall time in the site's zone → UTC
}

export function parseEnergyCsv(text: string, opts: { zone: string; intervalMinutes: 15 | 60; mode: 'interval' | 'cumulative' }): { intervals: ParsedInterval[]; report: ImportReport } {
  const rows = parseCsv(text);
  const report: ImportReport = { rows: Math.max(0, rows.length - 1), intervals: 0, firstInterval: null, lastInterval: null, errors: [], resets: 0, missingCells: 0, hourly: opts.intervalMinutes === 60 };
  const err = (line: number, message: string) => { if (report.errors.length < 200) report.errors.push({ line, message }); };
  if (!rows.length) { err(1, 'empty file'); return { intervals: [], report }; }
  const header = rows[0]!.map((h) => h.trim().toLowerCase().replace(/\s+/g, '_').replace(/_kwh(_m2)?$|\(kwh\)$/, ''));
  const tsCol = header.findIndex((h) => ['timestamp', 'interval_start', 'time', 'datetime'].includes(h));
  if (tsCol < 0) err(1, 'missing timestamp column (timestamp | interval_start)');
  const cols = METRICS.map((m) => [m, header.indexOf(m)] as const).filter(([, i]) => i >= 0);
  const poaCol = header.findIndex((h) => h === 'poa_irradiation' || h === 'poa');
  if (!cols.length) err(1, `no energy columns; expected any of ${METRICS.join(', ')} (kWh)`);
  if (report.errors.length) return { intervals: [], report };
  if (rows.length - 1 > MAX_IMPORT_ROWS) { err(1, `more than ${MAX_IMPORT_ROWS} rows; split the file`); return { intervals: [], report }; }
  const step = opts.intervalMinutes * 60_000;
  const parsed: { line: number; t: number; vals: Partial<Record<Metric, number | null>>; poa: number | null }[] = [];
  const seen = new Set<number>();
  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const t = parseTimestamp(r[tsCol!] ?? '', opts.zone);
    if (t == null) return err(line, `unreadable timestamp "${r[tsCol!] ?? ''}"`);
    if (t % step !== 0) return err(line, `timestamp is not on a ${opts.intervalMinutes}-minute boundary`);
    if (seen.has(t)) return err(line, 'duplicate timestamp in file');
    seen.add(t);
    const vals: Partial<Record<Metric, number | null>> = {};
    for (const [m, ci] of cols) {
      const cell = (r[ci] ?? '').trim();
      if (cell === '') { vals[m] = null; report.missingCells++; continue; }
      const v = Number(cell.replace(/,/g, ''));
      if (!Number.isFinite(v)) return err(line, `${m}: not a number "${cell}"`);
      if (opts.mode === 'interval' && v < 0) return err(line, `${m}: negative energy (use separate import and export columns)`);
      vals[m] = v;
    }
    const pc = poaCol >= 0 ? (r[poaCol] ?? '').trim() : '';
    const poa = pc === '' ? null : Number(pc);
    if (poa != null && (!Number.isFinite(poa) || poa < 0)) return err(line, 'poa_irradiation: invalid');
    parsed.push({ line, t, vals, poa });
  });
  if (report.errors.length) return { intervals: [], report };
  parsed.sort((a, b) => a.t - b.t);
  // Cumulative registers → interval energy (difference to the previous row); a decrease is a reset → missing.
  let series = parsed;
  if (opts.mode === 'cumulative') {
    series = [];
    for (let i = 1; i < parsed.length; i++) {
      const a = parsed[i - 1]!, b = parsed[i]!;
      if (b.t - a.t !== step) continue; // gap: no interval can be derived
      const vals: Partial<Record<Metric, number | null>> = {};
      for (const [m] of cols) {
        const va = a.vals[m], vb = b.vals[m];
        if (va == null || vb == null) vals[m] = null;
        else if (vb < va) { vals[m] = null; report.resets++; } else vals[m] = Math.round((vb - va) * 10_000) / 10_000;
      }
      series.push({ line: b.line, t: a.t, vals, poa: a.poa });
    }
  }
  const intervals: ParsedInterval[] = [];
  for (const s of series) {
    const allMissing = cols.every(([m]) => s.vals[m] == null);
    const split = opts.intervalMinutes === 60 ? 4 : 1;
    for (let k = 0; k < split; k++) {
      const values: Partial<Record<Metric, number | null>> = {};
      for (const [m] of cols) values[m] = s.vals[m] == null ? null : Math.round((s.vals[m]! / split) * 10_000) / 10_000;
      intervals.push({ start: s.t + k * 15 * 60_000, values, poa: s.poa == null ? null : s.poa / split, source: split > 1 ? 'calculated' : 'reported', quality: allMissing ? 'missing' : 'good' });
    }
  }
  report.intervals = intervals.length;
  report.firstInterval = intervals.length ? new Date(intervals[0]!.start).toISOString() : null;
  report.lastInterval = intervals.length ? new Date(intervals.at(-1)!.start).toISOString() : null;
  return { intervals, report };
}

const ImportQ = z.object({ interval: z.enum(['15', '60']).default('15'), mode: z.enum(['interval', 'cumulative']).default('interval'), dryRun: z.enum(['0', '1', 'true', 'false']).default('0') });
const ExportQ = z.object({ from: z.iso.date(), to: z.iso.date() });

export function registerEnergyImport(app: Hono<Env>, deps: Deps) {
  const siteFor = async (p: ReturnType<typeof requireAuth>, id: string, perm: 'energy.read' | 'energy.write') => {
    const s = (await deps.db.tx(ctxFor(p, 'energy.read'), (q) => q.query<Row>('SELECT id, tenant_id, timezone, commissioned_on FROM energy_sites WHERE id=$1', [id]))).rows[0];
    if (!s || !siteAllowed(p, 'energy.read', s.tenant_id as string, s.id as string)) throw notFound('energy site');
    if (perm === 'energy.write' && !(hasPerm(p, 'energy.write', s.tenant_id as string) && siteAllowed(p, 'energy.write', s.tenant_id as string, s.id as string))) throw new ApiError('forbidden', 'energy.write required to import data');
    return s;
  };

  app.post('/v1/energy/sites/:id/import', async (c) => {
    const p = requireAuth(c);
    const s = await siteFor(p, c.req.param('id'), 'energy.write');
    const q = queryParams(c, ImportQ);
    const ct = (c.req.header('content-type') ?? '').split(';')[0]!.trim();
    if (ct !== 'text/csv' && ct !== 'text/plain') throw new ApiError('unprocessable', 'send the file as text/csv');
    const text = await c.req.text();
    const { intervals, report } = parseEnergyCsv(text, { zone: String(s.timezone), intervalMinutes: Number(q.interval) as 15 | 60, mode: q.mode });
    const dry = q.dryRun === '1' || q.dryRun === 'true';
    if (report.errors.length || dry || !intervals.length) return c.json({ dryRun: dry, written: 0, corrected: 0, keptMeasured: 0, report }, report.errors.length ? 422 : 200);
    const sha = createHash('sha256').update(text).digest('hex');
    let written = 0, corrected = 0, keptMeasured = 0;
    await deps.db.tx({ tenantIds: [s.tenant_id as string], userId: p.userId }, async (qq) => {
      for (let i = 0; i < intervals.length; i += 500) {
        const chunk = intervals.slice(i, i + 500);
        const existing = new Map((await qq.query<Row>('SELECT interval_start, source FROM energy_intervals WHERE energy_site_id=$1 AND interval_start = ANY($2::timestamptz[])',
          [s.id, chunk.map((x) => new Date(x.start).toISOString())])).rows.map((r) => [new Date(r.interval_start as string).getTime(), r.source as string]));
        for (const x of chunk) {
          const prev = existing.get(x.start);
          if (prev === 'measured') { keptMeasured++; continue; }
          const v = (m: Metric) => (x.values[m] === undefined ? null : x.values[m]);
          await qq.query(`INSERT INTO energy_intervals (tenant_id,energy_site_id,interval_start,generation_kwh,consumption_kwh,grid_import_kwh,grid_export_kwh,battery_charge_kwh,battery_discharge_kwh,poa_irradiation_kwh_m2,source,quality,provider,received_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'csv_import',$13)
            ON CONFLICT (energy_site_id, interval_start) DO UPDATE SET generation_kwh=excluded.generation_kwh, consumption_kwh=excluded.consumption_kwh, grid_import_kwh=excluded.grid_import_kwh,
              grid_export_kwh=excluded.grid_export_kwh, battery_charge_kwh=excluded.battery_charge_kwh, battery_discharge_kwh=excluded.battery_discharge_kwh, poa_irradiation_kwh_m2=excluded.poa_irradiation_kwh_m2,
              source=excluded.source, quality=excluded.quality, provider=excluded.provider, received_at=excluded.received_at
            WHERE energy_intervals.source <> 'measured'`,
            [s.tenant_id, s.id, new Date(x.start).toISOString(), v('generation'), v('consumption'), v('grid_import'), v('grid_export'), v('battery_charge'), v('battery_discharge'), x.poa, x.source, x.quality, deps.now().toISOString()]);
          if (prev) corrected++; else written++;
        }
      }
      await audit(qq, c, { tenantId: s.tenant_id as string, action: 'energy.import.csv', category: 'energy', targetType: 'energy_site', targetId: s.id as string,
        detail: { sha256: sha, intervals: report.intervals, written, corrected, keptMeasured, resets: report.resets, hourly: report.hourly, first: report.firstInterval, last: report.lastInterval } });
    });
    return c.json({ dryRun: false, written, corrected, keptMeasured, report });
  });

  // Interval export with provenance: what Tropos holds, exactly as held (missing stays empty, never zero).
  app.get('/v1/energy/sites/:id/intervals.csv', async (c) => {
    const p = requireAuth(c);
    const s = await siteFor(p, c.req.param('id'), 'energy.read');
    const q = queryParams(c, ExportQ);
    const from = new Date(`${q.from}T00:00:00Z`), to = new Date(`${q.to}T00:00:00Z`);
    if (!(from < to) || to.getTime() - from.getTime() > 400 * 86_400_000) throw new ApiError('bad_request', 'invalid period (max 400 days)');
    const rows = (await deps.db.tx(ctxFor(p, 'energy.read'), (qq) => qq.query<Row>(`SELECT * FROM energy_intervals WHERE energy_site_id=$1 AND interval_start >= $2 AND interval_start < $3 ORDER BY interval_start`,
      [s.id, from.toISOString(), to.toISOString()]))).rows;
    const n = (v: unknown) => (v == null ? '' : String(num(v)));
    const lines = [['interval_start_utc', 'generation_kwh', 'consumption_kwh', 'grid_import_kwh', 'grid_export_kwh', 'battery_charge_kwh', 'battery_discharge_kwh', 'poa_irradiation_kwh_m2', 'source', 'quality', 'provider'].join(','),
      ...rows.map((r) => [iso(r.interval_start), n(r.generation_kwh), n(r.consumption_kwh), n(r.grid_import_kwh), n(r.grid_export_kwh), n(r.battery_charge_kwh), n(r.battery_discharge_kwh), n(r.poa_irradiation_kwh_m2), r.source, r.quality, String(r.provider).replace(/[^a-z0-9._-]/gi, '')].join(','))];
    await deps.db.sys((qq) => audit(qq, c, { tenantId: s.tenant_id as string, action: 'energy.export.intervals', category: 'data_access', targetType: 'energy_site', targetId: s.id as string, detail: { from: q.from, to: q.to, rows: rows.length } }));
    return c.body('﻿' + lines.join('\r\n') + '\r\n', 200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${s.id}-intervals-${q.from}_${q.to}.csv"` });
  });
}
