// Disclosure control for cross-product contributions (Phase C.6.0). Pure: no database access, so every rule is unit
// tested on its own. Methodology, limits and open policy decisions: docs/75-cross-product-reporting.md §4.
//
// The unit of release is a fixed grid: one calendar year of one indicator for one jurisdiction, with a monthly breakdown.
// Every figure ever shown for that grid (preview or submission) is recorded in a release ledger, and each new release is
// checked against all earlier ones, because a figure is disclosed to its readers whether or not it is later accepted.
//
// Rules, in order (fail closed: when safety cannot be established, nothing is released):
//  1. Contributors are counted over the whole cell: a site that reports in eight months is one contributor to the year
//     (C.6.0 defect A), and sessions are counted once each.
//  2. Primary suppression of a cell (or the year): fewer than minRecords records, fewer than minOrganisations
//     organisations, or one organisation above maxShare of the value (dominance).
//  3. A small year suppresses everything.
//  4. Sticky suppression: a month hidden in any earlier release of the same grid stays hidden, so a later release cannot
//     reveal it next to an earlier total.
//  5. Revisions: if the set of organisations differs from an earlier release by 1..minOrganisations-1 organisations (in
//     either direction), the difference would isolate them: everything is withheld. If the year's total changes with a
//     record difference of 1..minRecords-1, everything is withheld. A month whose value changed with a record difference
//     below minRecords is hidden.
//  6. Complementary suppression, repeated until stable: the hidden months taken together must not themselves be small
//     (they are recoverable as total − visible months); if they are, the smallest visible month is hidden too.

export interface DisclosurePolicy { minRecords: number; minOrganisations: number; maxShare: number }
/** One aggregate row: a month, an organisation, and a record key (a site id, or a session batch key). `n` records. */
export interface Unit { m: string; t: string; key: string; n: number; value: number }
export interface LedgerEntry { orgs: string[]; total: { records: number; value: number } | null; cells: { period: string; records: number; value: number }[]; hidden: string[] }
export interface Cell { period: string; value: number | null; records: number | null; status: 'published' | 'suppressed' | 'no_data' }
export type ReleaseStatus = 'published' | 'partly_suppressed' | 'suppressed' | 'no_data' | 'withheld_revision';
export interface Release { status: ReleaseStatus; total: Cell & { organisations: number | null }; cells: Cell[]; reasons: string[]; orgs: string[] }

interface Group { period: string; records: number; value: number; orgs: number; maxShare: number }

/** `distinctKeys`: records are distinct keys (sites) rather than a sum of `n` (sessions). */
export function group(units: Unit[], period: string, distinctKeys: boolean): Group {
  const records = distinctKeys ? new Set(units.map((u) => u.key)).size : units.reduce((s, u) => s + u.n, 0);
  const value = units.reduce((s, u) => s + u.value, 0);
  const byOrg = new Map<string, number>();
  for (const u of units) byOrg.set(u.t, (byOrg.get(u.t) ?? 0) + (value > 0 ? u.value : u.n));
  const denom = value > 0 ? value : units.reduce((s, u) => s + u.n, 0);
  const maxShare = denom > 0 ? Math.max(...byOrg.values()) / denom : 0;
  return { period, records, value, orgs: byOrg.size, maxShare };
}

const isSmall = (g: Group, p: DisclosurePolicy) => g.records > 0 && (g.records < p.minRecords || g.orgs < p.minOrganisations || g.maxShare > p.maxShare);

export function decideRelease(units: Unit[], months: string[], o: { policy: DisclosurePolicy; distinctKeys: boolean; ledger: LedgerEntry[]; round: (v: number) => number }): Release {
  const P = o.policy;
  const orgs = [...new Set(units.filter((u) => u.n > 0).map((u) => u.t))].sort();
  const year = group(units, 'total', o.distinctKeys);
  const months0 = months.map((m) => group(units.filter((u) => u.m === m), m, o.distinctKeys));
  const reasons: string[] = [];
  const nothing = (status: ReleaseStatus, why?: string): Release => {
    if (why) reasons.push(why);
    return { status, orgs, reasons, total: { period: 'total', value: null, records: null, status: year.records ? 'suppressed' : 'no_data', organisations: null },
      cells: months0.map((g) => ({ period: g.period, value: null, records: null, status: g.records ? 'suppressed' as const : 'no_data' as const })) };
  };
  if (year.records === 0) return nothing('no_data');
  if (isSmall(year, P)) return nothing('suppressed', 'the year is below the disclosure thresholds (records, organisations or dominance)');

  // 5a. Revisions that would isolate a few organisations, or a few records in the total, withhold everything.
  for (const L of o.ledger) {
    const added = orgs.filter((t) => !L.orgs.includes(t)).length, removed = L.orgs.filter((t) => !orgs.includes(t)).length;
    if ((added > 0 && added < P.minOrganisations) || (removed > 0 && removed < P.minOrganisations))
      return nothing('withheld_revision', `the organisations differ from an earlier release of this year by fewer than ${P.minOrganisations}; comparing the two would isolate them`);
    if (L.total) {
      const dr = Math.abs(year.records - L.total.records);
      if (o.round(year.value) !== L.total.value && dr < P.minRecords)
        return nothing('withheld_revision', `the year's total changed by fewer than ${P.minRecords} records since an earlier release; the difference would isolate them`);
    }
  }

  const hidden = new Set<string>();
  for (const g of months0) if (isSmall(g, P)) hidden.add(g.period); // 2. primary
  for (const L of o.ledger) for (const m of L.hidden) if (months0.find((g) => g.period === m)?.records) hidden.add(m); // 4. sticky
  for (const L of o.ledger) for (const c of L.cells) { // 5b. revised months
    const g = months0.find((x) => x.period === c.period);
    if (g && g.records && o.round(g.value) !== c.value && Math.abs(g.records - c.records) < P.minRecords) hidden.add(c.period);
  }
  // 6. Complementary suppression until the hidden months together are not small.
  for (;;) {
    const withData = months0.filter((g) => g.records > 0);
    const hid = withData.filter((g) => hidden.has(g.period));
    if (!hid.length) break;
    const combined = group(units.filter((u) => hidden.has(u.m)), 'hidden', o.distinctKeys);
    if (!isSmall(combined, P)) break;
    const next = withData.filter((g) => !hidden.has(g.period)).sort((a, b) => a.records - b.records || a.period.localeCompare(b.period))[0];
    if (!next) break; // every month hidden: only the (safe) total is released
    hidden.add(next.period);
  }
  const cells: Cell[] = months0.map((g) => !g.records ? { period: g.period, value: null, records: null, status: 'no_data' }
    : hidden.has(g.period) ? { period: g.period, value: null, records: null, status: 'suppressed' } : { period: g.period, value: o.round(g.value), records: g.records, status: 'published' });
  if (hidden.size) reasons.push(`${hidden.size} month(s) withheld (small groups, dominance, earlier releases or complementary suppression)`);
  return { status: hidden.size ? 'partly_suppressed' : 'published', orgs, reasons, cells,
    total: { period: 'total', value: o.round(year.value), records: year.records, status: 'published', organisations: year.orgs } };
}

/** What a release adds to the ledger: only what was shown. */
export function ledgerEntry(r: Release): LedgerEntry {
  return { orgs: r.orgs, total: r.total.status === 'published' ? { records: r.total.records!, value: r.total.value! } : null,
    cells: r.cells.filter((c) => c.status === 'published').map((c) => ({ period: c.period, records: c.records!, value: c.value! })),
    hidden: r.cells.filter((c) => c.status === 'suppressed').map((c) => c.period) };
}
