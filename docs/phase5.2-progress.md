# Phase 5.2 · Progress checkpoint

- **Branch:** `feature/tropos-phase5.2-integrity-polish`, from Phase 5.1 `1f3b458` (CI green on all four jobs)
- **Resume rule:** work through the list below in order. Each item is committed and pushed when it is verified.

## Status

| # | Workstream | State |
|---|---|---|
| 1 | Energy data accuracy and integrity | **Done** (commit below) |
| 2 | CSV import and customer reporting (UI, proxy limits, report digest and versions, dispute form) | Next |
| 3 | `npm run demo` reliability, Driver server and map security, demo smoke test | Pending |
| 4 | Institutional reporting and privacy (suppression, territories) | Pending |
| 5 | Targeted polish; charger-message concurrency register entry | Pending |
| 6 | Completion report, PR against 5.1 | Pending |

## 1 · Energy integrity: confirmed defects and fixes

| Defect (confirmed in code) | Fix |
|---|---|
| `computePerformance` treated a null channel as 0, and one flag (`hasImpExp`) covered both import and export. Import-only metering showed export = 0 "measured" and self-consumption ≈ 100 % | Every channel is independent. Ratios and savings use only paired intervals, and only when the pairs cover ≥ 95 % of generation intervals |
| An interval without generation was dropped entirely, hiding its consumption | Only `missing` or `suspect` intervals are excluded |
| All totals were labelled "measured", including imported or hourly-split data | Provenance is the weakest input (`reported` was added to the KPI provenance type). Dashboard, performance, reports and exports carry it |
| Peak demand from hourly-split data was presented as a 15-minute peak | A note says the true 15-minute peak may be higher |
| Fixed UTC offsets: `-4` defaults in KPIs, connector polling, the simulator and SQL `AT TIME ZONE 'America/Grenada'` | The site's IANA zone everywhere (`localHour`, `zoneOffsetHours`, SQL parameter) |
| Dashboard summary turned missing channels into 0 (`num(sum())`), computed self-consumption and savings from unpaired data, and counted planned sites as generation 0 | Totals are null when there is no data; paired sums; per-channel provenance; planned sites show `null` |
| CSV import replaced vendor-reported rows, and a partial-column file erased the row's other channels | Precedence rule (below). Channels missing from the file are kept only from an earlier import |
| The vendor simulator overwrote real data with simulated data | Simulated data writes only where the row is empty, simulated or missing |
| Connector writes could replace measured rows | Same precedence rule in SQL |
| Raw-payload de-duplication was global on `(adapter, sha256)`: identical bytes for another customer's plant were dropped | Unique on `(adapter, source_ref, site, sha256)` (migration 0019) |
| CSV import ran one SQL statement per interval (a 1-year file meant 35,040 round trips) | A bulk `unnest` upsert per 1,000 intervals. A 1-year, 15-minute file (35,040 rows) is tested |

**Precedence policy** (`packages/shared/src/domain/data-precedence.ts`, SQL `tropos_interval_rank`; a test checks the two agree):

| Rank | Data |
|---|---|
| 50 | Measured |
| 40 | Vendor-reported |
| 30 | Manually imported |
| 20 | Calculated |
| 10 | Estimated |
| 0 | Simulated or missing |

A row is replaced only by equal or higher rank.

**Assertions corrected, not weakened:**
- `energy.test.ts` expected the planned site's `generationKwh` to be `0`. It is now `null`, which is stricter: it encoded the defect.
- `energy-import.test.ts` "never overwrites connector-measured intervals" used a seeded *simulated* row as if it were measured. The fixture now sets a genuinely measured row. The assertion is unchanged.
- `energy-services.test.ts`: the fixture field `utcOffsetHours: -4` became `timeZone: 'America/Grenada'`.

**Known limitation (to be addressed in a later phase):** API period parameters (`from`, `to`) are UTC calendar days, not the site's local days.

**Tests:**
- `test/energy-integrity.test.ts`: 15 tests, passing on PGlite and on PostgreSQL 16 with RLS.
- Full `npm run check`: 306 Core API, 23 shared, 4 API client and 21 Driver tests.
- Energy and Operations e2e: 30 passing.
