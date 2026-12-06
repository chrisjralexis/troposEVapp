# Phase 6.6 progress: ecosystem QA, bug hunting, UI/UX refinement and pre-handover acceptance

| | |
|---|---|
| **Branch** | `feature/tropos-phase6.6-quality-ux`, from `faaeb99` (Phase 6.5 head; CI #220/#221 green) |
| **Draft PR** | against `feature/tropos-phase6.5-pilot-safety` |
| **Current micro-phase** | 6.6A: QA and defect remediation |
| **Defects** | [qa/defect-register.md](qa/defect-register.md) |
| **Resuming** | continue with the first checklist item that is not **Done** |

## Baseline (verified 5 Dec 2026)

`faaeb99` is the latest commit on every branch. PRs #1–#16 are open and in draft. CI runs #220/#221 are green.

Test baseline (Phase 6.5 final run, same commit):

| Suite | Result |
|---|---|
| PostgreSQL | 498/498 |
| Browser | 104/104 |
| PGlite | 496 + 2 skipped |
| Shared | 60 |
| Driver unit | 46 |

## 6.6A checklist

| # | Item | Status |
|---|---|---|
| A | Driver payment status consistency (`under_review`, receipts, top-up) | **Done** (D66-01…04) |
| B | Operations quiet refreshes vs sensitive actions | **Done** (D66-05); server-side claims verified: a concurrent second decision gets 409 |
| C | Provider lookup: multiple disagreeing records | **Done** (D66-06) |
| D | Energy regression tests missing from Phase 6.5 | **Done**. See below |
| E | Operations export coverage (10 screens) and formula injection | **Done** (D66-07…09). Grid exports; 9 screens (driver, notice, approvals, incidents, integrations, territories, reconciliation, subscriptions, csms-review) disabled with the reason. The platform consoles load their own data and have no table to export |
| F | Time zones and regional formatting | **Done** (D66-10). Remaining, recorded: Energy chart default 'from' dates in UTC (at most one day, P3); subscription dates and the provider settlement day await owner decisions (D-13) |
| G | Debt: CI action deprecations, advisories, types | **Done** (D66-11; CI green, no annotations) |
| — | Screen inventory (docs/qa/screen-coverage.md) and exploratory browser run with console/network capture | **Done**. `qa-sweep.spec.ts`: 158 visits at 390 and 1440 px, 29 findings → 0 (D66-12, D66-13); now a regression gate |
| — | Failure injection (HTTP codes, slow, offline, double submit) | **Done for HTTP codes, malformed bodies, proxy pages and network resets** (D66-14…16): `failure-matrix.spec.ts`, 10 failure kinds × Operations, Energy, Transition. Already covered elsewhere: 401 expiry, 503 partial outage (operations.spec), Driver offline and decline (driver-*.spec), double submit of money actions (server claims, 6.5/6.6 B). Slow responses: covered by the Phase 6.5 late-answer tests |
| — | Cross-application workflows | **Done**. Mapped below; one gap filled (B, tariff published mid-session) |

## D. Energy regression coverage for the Phase 6.5 fixes

| Phase 6.5 fix | Test (e2e `energy.spec.ts`, "Phase 6.6") | Fails on pre-6.5 code? |
|---|---|---|
| Values typed for one site carrying to another | "a value typed for one site (ingestion day) …" | **Yes.** Forms reset when opened, so the reachable carry-over was the Data tab's ingestion day: a simulated ingest could be sent for the new site with the old site's date |
| Temporary account-request failure signing the person out | "a temporary failure of the account request …" (a 503 on `/v1/me`, then a reload) | **Yes** |
| Late report-acknowledgement answer | "a late report-acknowledgement answer for the previous site …" | **No.** The card remounts per site, so React already discards the late answer; kept as a guard. The 6.5 cancellation is defence in depth |
| Wrong-site mutation guard | Covered by the Phase 6.5 "late answer for the previous site" test (data on screen always matches the selected site) | The guard is defence in depth and cannot be triggered from the interface |

Energy browser suite: 22/22.

## Cross-application workflows A–G

Each workflow is exercised **through the public API** across the applications' roles on the same records, in the API suites (PGlite and PostgreSQL) and, where a screen is involved, in the browser suite. These are automated tests, not manual exploration.

| Workflow | Tests | Result |
|---|---|---|
| A · EV charging: Driver start → Core → payment → receipt → Operations → reconciliation | `cross-platform` (session list, receipt/payment/ledger agree), `interop` A, `workflows` 1, `recon-cases` (incl. Phase 6.6 under review), `driver-charging.spec` | Pass |
| B · Tariff updates: Operations publishes → Driver sees → session priced → receipt | `interop` A; **new** `interop` "Phase 6.6 workflow B" (published mid-session: running session keeps its version, next session uses the new one); `charging` "tariff_changed" at start | Pass (no defect) |
| C · Fleet: assignment → Driver → fleet-account charging → readiness, costs | `interop` B, `cross-platform` fleet assignments, `charging` fleet depot | Pass |
| D · Energy maintenance: alarm → work order → technician → closure | `cross-platform` Energy, `interop` D, `workflows` 8, `energy.spec` | Pass |
| E · Energy data integrity: import → gaps stay gaps → KPIs → report | `energy-import`, `energy-integrity`, `report-integrity`, `energy.spec` (Phase 6.6 D) | Pass |
| F · Transition reporting: submission → review → two-person release → manifest → reports | `transition-governance`, `transition-release`, `transition-reports`, `transition.spec` | Pass |
| G · Organisation and access: deactivate/reactivate, roles, cross-organisation refusal | `cross-platform` deactivation, `isolation-matrix`, `platform-orgs`, Operations 403/401 e2e | Pass |
