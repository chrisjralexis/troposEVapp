// Tropos Transition — energy-transition indicators, methodology register and submission validation (Phase 6 WS8).
// Pure functions: the API computes indicators only from data it holds, with explicit numerator, denominator,
// period and electricity-system boundary. A missing input makes an indicator UNAVAILABLE — never a fabricated or
// zero-filled national figure. Renewable GENERATION share and renewable CAPACITY share are separate indicators.

export const DATA_STATUSES = ['measured', 'reported', 'verified', 'estimated', 'projected', 'simulated', 'unavailable'] as const;
export type DataStatus = (typeof DATA_STATUSES)[number];
/** Weakest-first order used to label a computed value by its weakest input. */
const WEAKEST: DataStatus[] = ['simulated', 'projected', 'estimated', 'reported', 'measured', 'verified'];

export const RENEWABLE_TECH = ['solar_utility', 'solar_distributed', 'solar_ci', 'wind', 'geothermal', 'hydro', 'other_renewable'] as const;
export const FOSSIL_TECH = ['diesel', 'hfo', 'other_fossil'] as const;
export const GENERATION_TECH = [...RENEWABLE_TECH, ...FOSSIL_TECH] as const;
export const DATASET_KINDS = ['generation', 'capacity', 'projects', 'ndc', 'ev'] as const;
export type DatasetKind = (typeof DATASET_KINDS)[number];

export interface TransitionMethod {
  indicator: string; version: string; name: string; unit: string;
  numerator: string; denominator: string | null; boundary: string; exclusions: string[];
  status: 'draft' | 'approved';
}

/** Methodology register (versioned). 'draft' until the responsible national authority approves it. */
export const TRANSITION_METHODS: readonly TransitionMethod[] = [
  { indicator: 're_generation_share', version: '1.0', name: 'Renewable electricity generation share', unit: '%',
    numerator: 'Net renewable electricity generation in the period (utility and IPP solar, commercial and distributed solar, wind, geothermal, hydro, other renewable), MWh',
    denominator: 'Total net electricity generation in the period (renewable + fossil) plus reported imports, MWh',
    boundary: 'The selected electricity system(s) of the jurisdiction; systems are summed only when every selected system reports',
    exclusions: ['Battery discharge (storage shifts energy; it is not generation)', 'Exports are not subtracted from generation', 'Distributed solar counted once, as gross generation — never also as exports to the grid', 'An aggregate "all technologies" row is not combined with per-technology rows'],
    status: 'draft' },
  { indicator: 're_capacity_share', version: '1.0', name: 'Renewable installed capacity share', unit: '%',
    numerator: 'Operational renewable capacity at the end of the period, MW AC', denominator: 'Total operational generating capacity at the end of the period, MW AC',
    boundary: 'As above', exclusions: ['Pipeline capacity (planned, under construction)', 'DC nameplate (MWp)', 'Battery storage power'], status: 'draft' },
  { indicator: 'fossil_generation_share', version: '1.0', name: 'Fossil-fuel dependency of electricity generation', unit: '%',
    numerator: 'Fossil-fuel generation (diesel, HFO, other fossil), MWh', denominator: 'Same denominator as re_generation_share', boundary: 'As above', exclusions: ['Battery discharge'], status: 'draft' },
  { indicator: 'electricity_demand', version: '1.0', name: 'Electricity demand (net generation + imports)', unit: 'MWh',
    numerator: 'Total net generation plus reported imports', denominator: null, boundary: 'As above', exclusions: ['Battery discharge'], status: 'draft' },
  { indicator: 'storage_capacity', version: '1.0', name: 'Battery storage capacity', unit: 'MW / MWh',
    numerator: 'Operational battery storage power (MW) and energy (MWh), reported separately', denominator: null, boundary: 'As above', exclusions: ['Planned storage'], status: 'draft' },
  { indicator: 'power_sector_co2', version: '1.0', name: 'Power-sector CO₂ from diesel generation (estimate)', unit: 't CO₂',
    numerator: 'Diesel consumed for generation (litres) × 2.68 kg CO₂ per litre (IPCC 2006 default for gas/diesel oil; status: verify)', denominator: null,
    boundary: 'Electricity generation only — not an economy-wide inventory', exclusions: ['HFO and other fuels until their consumption and factors are submitted', 'Non-CO₂ gases'], status: 'draft' },
  { indicator: 'ev_stock', version: '1.0', name: 'Electric vehicles in use', unit: 'vehicles',
    numerator: 'Battery-electric plus plug-in hybrid vehicles registered at the end of the period (submitted by the licensing authority)', denominator: null,
    boundary: 'Jurisdiction', exclusions: ['Vehicles registered only on Tropos'], status: 'draft' },
];
export const methodFor = (indicator: string) => TRANSITION_METHODS.find((m) => m.indicator === indicator);
export const DIESEL_KG_CO2_PER_LITRE = 2.68;

export interface Observation { systemId: string; period: string; metric: string; technology: string; value: number | null; dataStatus: DataStatus }
export interface IndicatorValue {
  indicator: string; name: string; unit: string; method: string;
  value: number | null; status: 'calculated' | 'unavailable';
  inputStatus: DataStatus | null; numerator: number | null; denominator: number | null;
  reason: string | null; notes: string[];
  /** For storage: energy in MWh beside power in MW. */
  secondary?: { value: number | null; unit: string };
}

function weakest(list: DataStatus[]): DataStatus | null {
  return WEAKEST.find((s) => list.includes(s)) ?? null;
}
const r1 = (x: number) => Math.round(x * 10) / 10;

/**
 * Compute the indicators for one period over the given systems. Every system in `systems` must report what an
 * indicator needs, otherwise the indicator is unavailable (a partial national figure is never presented as whole).
 */
export function computeIndicators(obs: Observation[], systems: string[]): IndicatorValue[] {
  const out: IndicatorValue[] = [];
  const base = (indicator: string) => { const m = methodFor(indicator)!; return { indicator, name: m.name, unit: m.unit, method: `${m.indicator}@${m.version}` }; };
  const unavailable = (indicator: string, reason: string, notes: string[] = []): IndicatorValue => ({ ...base(indicator), value: null, status: 'unavailable', inputStatus: null, numerator: null, denominator: null, reason, notes });
  const inSys = obs.filter((o) => systems.includes(o.systemId));

  // ── generation-based indicators ──
  const gen = inSys.filter((o) => o.metric === 'generation_mwh');
  const missingSystems = systems.filter((s) => !gen.some((o) => o.systemId === s));
  const aggregateOnly = systems.filter((s) => gen.some((o) => o.systemId === s && o.technology === 'all') && !gen.some((o) => o.systemId === s && o.technology !== 'all' && o.technology !== 'battery'));
  const perTech = gen.filter((o) => (GENERATION_TECH as readonly string[]).includes(o.technology));
  const genNotes: string[] = [];
  if (gen.some((o) => o.technology === 'battery')) genNotes.push('Battery discharge reported and excluded (storage is not generation).');
  if (systems.some((s) => gen.some((o) => o.systemId === s && o.technology === 'all')) && !aggregateOnly.length) genNotes.push('An "all technologies" total was ignored in favour of per-technology rows (no double counting).');
  const imports = inSys.filter((o) => o.metric === 'imports_mwh');
  const nullGen = perTech.filter((o) => o.value == null);
  const genReason = missingSystems.length ? `no generation data for ${missingSystems.join(', ')}`
    : aggregateOnly.length ? `only an "all technologies" total for ${aggregateOnly.join(', ')}: the renewable part cannot be separated`
      : nullGen.length ? `generation unavailable for ${[...new Set(nullGen.map((o) => `${o.systemId}/${o.technology}`))].join(', ')}` : null;
  if (genReason) {
    for (const i of ['re_generation_share', 'fossil_generation_share', 'electricity_demand']) out.push(unavailable(i, genReason, genNotes));
  } else {
    const re = perTech.filter((o) => (RENEWABLE_TECH as readonly string[]).includes(o.technology)).reduce((a, o) => a + o.value!, 0);
    const fossil = perTech.filter((o) => (FOSSIL_TECH as readonly string[]).includes(o.technology)).reduce((a, o) => a + o.value!, 0);
    const imp = imports.reduce((a, o) => a + (o.value ?? 0), 0);
    const notes = [...genNotes, imports.length ? `Imports of ${r1(imp)} MWh included in the denominator.` : 'No imports reported: the system(s) are treated as isolated.'];
    if (imports.some((o) => o.value == null)) notes.push('An imports value was unavailable and is not counted.');
    const denom = re + fossil + imp;
    const st = weakest([...perTech, ...imports].map((o) => o.dataStatus).filter((s) => s !== 'unavailable'));
    if (denom <= 0) for (const i of ['re_generation_share', 'fossil_generation_share']) out.push(unavailable(i, 'total supply is zero', notes));
    else {
      out.push({ ...base('re_generation_share'), value: r1((re / denom) * 100), status: 'calculated', inputStatus: st, numerator: r1(re), denominator: r1(denom), reason: null, notes });
      out.push({ ...base('fossil_generation_share'), value: r1((fossil / denom) * 100), status: 'calculated', inputStatus: st, numerator: r1(fossil), denominator: r1(denom), reason: null, notes });
    }
    out.push({ ...base('electricity_demand'), value: r1(denom), status: 'calculated', inputStatus: st, numerator: r1(denom), denominator: null, reason: null, notes });
  }

  // ── capacity-based indicators (operational capacity, MW AC) ──
  const cap = inSys.filter((o) => o.metric === 'capacity_mw_ac' && (GENERATION_TECH as readonly string[]).includes(o.technology));
  const capMissing = systems.filter((s) => !cap.some((o) => o.systemId === s));
  if (capMissing.length || cap.some((o) => o.value == null)) out.push(unavailable('re_capacity_share', capMissing.length ? `no capacity data for ${capMissing.join(', ')}` : 'a capacity value is unavailable'));
  else {
    const reCap = cap.filter((o) => (RENEWABLE_TECH as readonly string[]).includes(o.technology)).reduce((a, o) => a + o.value!, 0);
    const all = cap.reduce((a, o) => a + o.value!, 0);
    out.push(all > 0 ? { ...base('re_capacity_share'), value: r1((reCap / all) * 100), status: 'calculated', inputStatus: weakest(cap.map((o) => o.dataStatus)), numerator: r1(reCap), denominator: r1(all), reason: null,
      notes: ['Operational capacity only; the project pipeline is reported separately.', 'Not interchangeable with the generation share.'] } : unavailable('re_capacity_share', 'total capacity is zero'));
  }
  const sMw = inSys.filter((o) => o.metric === 'storage_mw'), sMwh = inSys.filter((o) => o.metric === 'storage_mwh');
  if (!sMw.length || sMw.some((o) => o.value == null)) out.push(unavailable('storage_capacity', 'no battery storage capacity reported'));
  else out.push({ ...base('storage_capacity'), value: r1(sMw.reduce((a, o) => a + o.value!, 0)), unit: 'MW', status: 'calculated', inputStatus: weakest([...sMw, ...sMwh].map((o) => o.dataStatus)), numerator: null, denominator: null, reason: null,
    notes: ['Storage power and energy are reported separately and are not generation capacity.'], secondary: { value: sMwh.length && sMwh.every((o) => o.value != null) ? r1(sMwh.reduce((a, o) => a + o.value!, 0)) : null, unit: 'MWh' } });

  // ── emissions (estimate) and EVs ──
  const diesel = inSys.filter((o) => o.metric === 'diesel_litres');
  if (!diesel.length || diesel.some((o) => o.value == null)) out.push(unavailable('power_sector_co2', 'no diesel consumption submitted'));
  else { const l = diesel.reduce((a, o) => a + o.value!, 0); out.push({ ...base('power_sector_co2'), value: r1((l * DIESEL_KG_CO2_PER_LITRE) / 1000), status: 'calculated', inputStatus: 'estimated', numerator: l, denominator: null, reason: null,
    notes: ['Estimate: fuel × default factor (status: verify). Electricity generation only; not an economy-wide inventory.'] }); }
  const ev = inSys.filter((o) => o.metric === 'ev_stock');
  if (!ev.length || ev.some((o) => o.value == null)) out.push(unavailable('ev_stock', 'no vehicle-registry data submitted'));
  else out.push({ ...base('ev_stock'), value: ev.reduce((a, o) => a + o.value!, 0), status: 'calculated', inputStatus: weakest(ev.map((o) => o.dataStatus)), numerator: null, denominator: null, reason: null, notes: [] });
  return out;
}

// ── Submission CSV validation ──
export interface ValidationIssue { line: number; message: string }
export type ParsedRows =
  | { kind: 'observations'; rows: Observation[] }
  | { kind: 'projects'; rows: { systemId: string; name: string; technology: string; segment: string; status: string; acMw: number | null; dcMwp: number | null; storageMw: number | null; storageMwh: number | null; commissionedYear: number | null; dataStatus: DataStatus }[] }
  | { kind: 'ndc'; rows: { ndcVersion: string; code: string; scope: string; description: string; conditionality: string; baselineYear: number | null; targetYear: number; indicator: string | null; targetValue: number | null; unit: string | null; responsibleAgency: string | null; implementationStatus: string; evidenceRef: string | null }[] };

const METRICS_FOR: Record<Exclude<DatasetKind, 'projects' | 'ndc'>, string[]> = {
  generation: ['generation_mwh', 'imports_mwh', 'exports_mwh', 'demand_mwh', 'diesel_litres'],
  capacity: ['capacity_mw_ac', 'capacity_mwp_dc', 'storage_mw', 'storage_mwh'],
  ev: ['ev_stock'],
};
export const CSV_HEADERS: Record<DatasetKind, string[]> = {
  generation: ['system_id', 'period', 'metric', 'technology', 'value', 'data_status', 'note'],
  capacity: ['system_id', 'period', 'metric', 'technology', 'value', 'data_status', 'note'],
  ev: ['system_id', 'period', 'metric', 'technology', 'value', 'data_status', 'note'],
  projects: ['system_id', 'name', 'technology', 'segment', 'status', 'ac_mw', 'dc_mwp', 'storage_mw', 'storage_mwh', 'commissioned_year', 'data_status'],
  ndc: ['ndc_version', 'code', 'scope', 'description', 'conditionality', 'baseline_year', 'target_year', 'indicator', 'target_value', 'unit', 'responsible_agency', 'implementation_status', 'evidence_ref'],
};
const TECH = [...GENERATION_TECH, 'battery', 'all', 'ev_bev', 'ev_phev'];

function splitCsv(text: string): string[][] {
  const out: string[][] = []; let row: string[] = []; let f = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (q) { if (ch === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (ch === '"') q = false; else f += ch; continue; }
    if (ch === '"') q = true; else if (ch === ',') { row.push(f); f = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(f); out.push(row); row = []; f = ''; } else f += ch;
  }
  if (f.length || row.length) { row.push(f); out.push(row); }
  return out.filter((r) => r.some((x) => x.trim() !== ''));
}
const numOrNull = (s: string | undefined): number | null | 'bad' => { const t = (s ?? '').trim(); if (t === '') return null; const n = Number(t); return Number.isFinite(n) && n >= 0 ? n : 'bad'; };

/** Parse and validate a submission. `period` is the dataset's period label (YYYY or YYYY-MM); rows must fall in it. */
export function validateSubmission(kind: DatasetKind, csv: string, ctx: { systems: string[]; period: string; synthetic?: boolean }): { ok: boolean; issues: ValidationIssue[]; parsed: ParsedRows | null; rowCount: number } {
  const lines = splitCsv(csv);
  const issues: ValidationIssue[] = [];
  if (lines.length < 2) return { ok: false, issues: [{ line: 1, message: 'the file needs a header row and at least one data row' }], parsed: null, rowCount: 0 };
  const header = lines[0]!.map((h) => h.trim().toLowerCase());
  const want = CSV_HEADERS[kind];
  if (want.some((h, i) => header[i] !== h)) return { ok: false, issues: [{ line: 1, message: `header must be: ${want.join(',')}` }], parsed: null, rowCount: 0 };
  const body = lines.slice(1).map((cells, i) => ({ line: i + 2, get: (k: string) => (cells[want.indexOf(k)] ?? '').trim() }));
  if (body.length > 5000) issues.push({ line: 1, message: 'at most 5,000 rows per submission' });
  const status = (l: number, v: string): DataStatus | null => {
    if (!(DATA_STATUSES as readonly string[]).includes(v)) { issues.push({ line: l, message: `data_status must be one of ${DATA_STATUSES.join(', ')}` }); return null; }
    // Provenance must be consistent: a dataset declared real cannot carry simulated rows (the database refuses it too).
    if (v === 'simulated' && ctx.synthetic === false) issues.push({ line: l, message: 'a dataset that is not marked synthetic cannot contain simulated rows' });
    return v as DataStatus;
  };

  if (kind === 'generation' || kind === 'capacity' || kind === 'ev') {
    const rows: Observation[] = [];
    const seen = new Set<string>();
    for (const r of body) {
      const sys = r.get('system_id'), period = r.get('period'), metric = r.get('metric'), tech = r.get('technology');
      if (!ctx.systems.includes(sys)) issues.push({ line: r.line, message: `unknown electricity system ${sys || '(empty)'} for this jurisdiction` });
      if (!(period === ctx.period || period.startsWith(`${ctx.period}-`))) issues.push({ line: r.line, message: `period ${period || '(empty)'} is outside the dataset period ${ctx.period}` });
      if (!METRICS_FOR[kind].includes(metric)) issues.push({ line: r.line, message: `metric ${metric || '(empty)'} is not allowed in a ${kind} dataset (${METRICS_FOR[kind].join(', ')})` });
      if (!TECH.includes(tech)) issues.push({ line: r.line, message: `unknown technology ${tech || '(empty)'}` });
      if (metric === 'storage_mw' || metric === 'storage_mwh') { if (tech !== 'battery') issues.push({ line: r.line, message: 'storage rows use technology battery' }); }
      else if (kind === 'capacity' && tech === 'battery') issues.push({ line: r.line, message: 'battery capacity is reported as storage_mw / storage_mwh, not generation capacity' });
      const v = numOrNull(r.get('value'));
      const st = status(r.line, r.get('data_status'));
      if (v === 'bad') issues.push({ line: r.line, message: 'value must be a non-negative number or empty (unavailable)' });
      if (v === null && st && st !== 'unavailable') issues.push({ line: r.line, message: 'an empty value must have data_status unavailable (missing is never zero)' });
      if (v !== null && v !== 'bad' && st === 'unavailable') issues.push({ line: r.line, message: 'data_status unavailable needs an empty value' });
      const key = `${sys}|${period}|${metric}|${tech}`;
      if (seen.has(key)) issues.push({ line: r.line, message: `duplicate row for ${sys} ${period} ${metric} ${tech}` }); seen.add(key);
      if (st && v !== 'bad') rows.push({ systemId: sys, period, metric, technology: tech, value: v, dataStatus: st });
    }
    return { ok: issues.length === 0, issues, parsed: issues.length ? null : { kind: 'observations', rows }, rowCount: body.length };
  }
  if (kind === 'projects') {
    const rows: Extract<ParsedRows, { kind: 'projects' }>['rows'] = [];
    for (const r of body) {
      const sys = r.get('system_id'), seg = r.get('segment'), stt = r.get('status'), tech = r.get('technology');
      if (!ctx.systems.includes(sys)) issues.push({ line: r.line, message: `unknown electricity system ${sys || '(empty)'}` });
      if (!r.get('name')) issues.push({ line: r.line, message: 'name is required' });
      if (!['residential_distributed', 'commercial_industrial', 'utility_scale'].includes(seg)) issues.push({ line: r.line, message: 'segment must be residential_distributed, commercial_industrial or utility_scale' });
      if (!['planned', 'under_construction', 'operational', 'decommissioned'].includes(stt)) issues.push({ line: r.line, message: 'status must be planned, under_construction, operational or decommissioned' });
      if (![...GENERATION_TECH, 'battery'].includes(tech)) issues.push({ line: r.line, message: `unknown technology ${tech || '(empty)'}` });
      const n = { ac: numOrNull(r.get('ac_mw')), dc: numOrNull(r.get('dc_mwp')), sMw: numOrNull(r.get('storage_mw')), sMwh: numOrNull(r.get('storage_mwh')), yr: numOrNull(r.get('commissioned_year')) };
      if (Object.values(n).includes('bad')) issues.push({ line: r.line, message: 'capacities and year must be non-negative numbers or empty' });
      if (tech === 'battery' && (n.sMw == null || n.sMwh == null)) issues.push({ line: r.line, message: 'a battery project needs both storage_mw and storage_mwh' });
      if (tech !== 'battery' && n.ac == null) issues.push({ line: r.line, message: 'a generation project needs ac_mw (AC capacity)' });
      if (stt === 'operational' && n.yr == null) issues.push({ line: r.line, message: 'an operational project needs commissioned_year' });
      if (stt !== 'operational' && stt !== 'decommissioned' && n.yr != null) issues.push({ line: r.line, message: 'commissioned_year is only for operational or decommissioned projects (pipeline is kept separate)' });
      const st = status(r.line, r.get('data_status'));
      if (st && !Object.values(n).includes('bad')) rows.push({ systemId: sys, name: r.get('name'), technology: tech, segment: seg, status: stt, acMw: n.ac as number | null, dcMwp: n.dc as number | null, storageMw: n.sMw as number | null, storageMwh: n.sMwh as number | null, commissionedYear: n.yr as number | null, dataStatus: st });
    }
    return { ok: issues.length === 0, issues, parsed: issues.length ? null : { kind: 'projects', rows }, rowCount: body.length };
  }
  const rows: Extract<ParsedRows, { kind: 'ndc' }>['rows'] = [];
  const indicators = TRANSITION_METHODS.map((m) => m.indicator);
  for (const r of body) {
    const scope = r.get('scope'), cond = r.get('conditionality'), impl = r.get('implementation_status'), ind = r.get('indicator');
    const by = numOrNull(r.get('baseline_year')), ty = numOrNull(r.get('target_year')), tv = numOrNull(r.get('target_value'));
    if (!r.get('ndc_version') || !r.get('code') || !r.get('description')) issues.push({ line: r.line, message: 'ndc_version, code and description are required' });
    if (!['energy_sector', 'electricity', 'transport', 'economy_wide', 'other_sector'].includes(scope)) issues.push({ line: r.line, message: 'scope must be energy_sector, electricity, transport, economy_wide or other_sector' });
    if (!['conditional', 'unconditional'].includes(cond)) issues.push({ line: r.line, message: 'conditionality must be conditional or unconditional' });
    if (!['not_started', 'in_progress', 'achieved', 'off_track', 'unknown'].includes(impl)) issues.push({ line: r.line, message: 'implementation_status must be not_started, in_progress, achieved, off_track or unknown' });
    if (ty === null || ty === 'bad') issues.push({ line: r.line, message: 'target_year is required' });
    if (by === 'bad' || tv === 'bad') issues.push({ line: r.line, message: 'baseline_year and target_value must be numbers or empty' });
    if (typeof by === 'number' && typeof ty === 'number' && by >= ty) issues.push({ line: r.line, message: 'baseline_year must be before target_year' });
    if (ind && !indicators.includes(ind)) issues.push({ line: r.line, message: `indicator ${ind} is not in the methodology register` });
    if (ind && scope === 'economy_wide') issues.push({ line: r.line, message: 'an economy-wide target cannot be linked to an energy indicator (energy progress is not economy-wide progress)' });
    if (typeof ty === 'number' && by !== 'bad' && tv !== 'bad') rows.push({ ndcVersion: r.get('ndc_version'), code: r.get('code'), scope, description: r.get('description'), conditionality: cond, baselineYear: by, targetYear: ty, indicator: ind || null,
      targetValue: tv, unit: r.get('unit') || null, responsibleAgency: r.get('responsible_agency') || null, implementationStatus: impl, evidenceRef: r.get('evidence_ref') || null });
  }
  return { ok: issues.length === 0, issues, parsed: issues.length ? null : { kind: 'ndc', rows }, rowCount: body.length };
}
