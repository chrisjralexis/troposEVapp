# Consolidated defect register

**Sources:**
- Replit phases A–C.2: `phase-c1-defects.md`, `phase-c2-defects.md`, `claude-core-remediation-handover.md`;
- Claude phases 6.x: the phase reports;
- this programme (C.2.2 onwards).

**Branches:**
- C.2.2: `feature/tropos-c2.2-core-remediation`, from handover `4144e5e`;
- C.3: `feature/tropos-c3-driver`, from `137d762`;
- C.4: `feature/tropos-c4-transition-assurance`, from `f49beb5`.

**Status values:**
- **Fixed:** corrected, with a regression test.
- **Open:** reproduced and not yet fixed.
- **Decision:** needs an owner policy decision before any change.
- **Blocked:** needs an external dependency.

**"Runner"** means `scripts/qa/phase-c1-core.mts` / `phase-c2-operations.mts`. They exit 2 while an issue or a blocked required workflow remains, and 1 on a harness failure.

## Core defects (C.2.2)

| ID | Severity | Summary | Status | Fix (commit) | Regression evidence |
|---|---|---|---|---|---|
| C2-FIN-01 | High | Invited fleet driver could not read their own captured wallet credit (RLS: wallets in `ten_public`) | **Fixed** | 0042 own-row read policies (`6543956`) | `c22-wallet-visibility.test.ts` (PGlite and PostgreSQL); runner `new-driver-first-wallet-credit` |
| COMM-01 | High | 6th energy asset accepted over a limit of 5 | **Fixed** | asset quantity at device registration (`5fe7ce8`) | `c22-entitlements.test.ts` incl. race; runner `licensed-asset-limit` |
| COMM-02 / C2-LIC-02 | High | Distinct user accepted over the seat limit | **Fixed** | seat check at invitation acceptance and membership grant (`5fe7ce8`) | `c22-entitlements.test.ts`; runners `licensed-user-limit`, `licensed-user-overflow` |
| COMM-03 | High | Energy site created under a fleet-only plan | **Fixed** | product-feature check (`5fe7ce8`) | `c22-entitlements.test.ts`; runner `product-specific-entitlement` |
| C2-LIC-01 | High | 6th charging site over a limit of 5 | **Fixed** | site quantity on `POST /v1/sites` (`5fe7ce8`) | `c22-entitlements.test.ts` incl. race; runner `licensed-sixth-site` |
| C2-LIC-03 | High | Public-network charger added under a fleet-only plan | **Fixed** | feature rule: public needs charging-network; restricted depot allowed under fleet (`5fe7ce8`) | `c22-entitlements.test.ts`; runner `fleet-plan-charging-feature` |
| DATA-01 | High | Synthetic data basis with a Generation KPI labelled measured | **Fixed** | `simulated` provenance class in the shared calculator; interval and alarm classification (`454bccd`) | `c22-provenance.test.ts` (API, HTML, CSV); runner `synthetic-kpi-provenance` |
| C2-WF-01 | High (workflow) | No customer fleet-vehicle creation (404); 20 vehicles needed SQL | **Fixed** | `/v1/fleet/vehicles` + edit, archive, CSV import, Operations panels (`7a01247`) | `c22-fleet-onboarding.test.ts` (20 accepted, 21st refused); runner registers via API; e2e `C.2.2D` |
| QA-H-01 | Low (harness) | Runners failed on a fresh checkout (missing `generated-artifacts/`) | **Fixed** | `mkdir` in runners (`6543956`) | runners exit 2/0 instead of 1 |
| QA-H-02 | Medium (harness) | A blocked required workflow exited 0 (could read as passing) | **Fixed** | blocked counts as failing (`7a01247`) | C.2 runner exit code |

## C.3 defects (detail in `phase-c3-defects.md`)

| ID | Severity | Summary | Status | Regression evidence |
|---|---|---|---|---|
| DRV-01 | High (crash) | Driver map crashed on an unknown network code | **Fixed** | `network-fallback.test.ts` |
| CI-DOCKER-01 | High (release) | Operations container imported a file the image lacks | **Fixed** | server tests; CI Docker smoke |
| E2E-C2-01 | Low (test) | Browser test asserted the old onboarding gap | **Fixed** | `operations-phase-c2.spec.ts` |
| FLT-01 | Medium | Archived vehicles still counted and assignable | **Fixed** | `c3-fleet-lifecycle.test.ts` |
| FLT-02 | Medium | Vehicle archivable mid-charge | **Fixed** | `c3-fleet-lifecycle.test.ts` |
| FLT-03 | Medium | CSV dry run silent on licence headroom | **Fixed** | `c3-fleet-lifecycle.test.ts` |
| INV-01 | High (security) | Invitation not single use under concurrency; revoke race misreported | **Fixed** | `c3-invitations.test.ts` (PGlite, PostgreSQL) |
| INV-02 | High (security) | OIDC acceptance not bound to the invited e-mail; subject could be attached to another account | **Fixed** | `oidc.test.ts` |
| DRV-02 | Medium (data honesty) | Live Driver analytics showed design figures tagged MEASURED | **Fixed** | e2e `driver.spec.ts` (DRV-02) |
| A11Y-C3-01 | Medium | Contrast 2.38:1 on two Driver hero labels | **Fixed** | QA sweep gate |
| A11Y-C3-02 | Medium | Notification card spoken name omitted visible text | **Fixed** | QA sweep gate |
| UX-01 | Low | "Help & contact" has no help content | **Open** (owner to supply support channel) | — |
| A11Y-768-01 | Medium | Energy calendar day cells below target size at 768 px (axe `target-size`, 4 screens). C.5 also found 7–10 px targets at 320–430 px, hidden because axe runs only at the widest swept width | **Fixed in C.5.1**: 24 px minimum per day, the strip scrolls sideways (opening at the latest day), one Tab stop with arrow keys | `energy.spec.ts` (C.5.1); Energy sweep 0 findings at 8 widths |
| A11Y-768-02 | Medium | Energy equipment screen: scrollable region not keyboard-focusable at 768 px | **Fixed in C.5.1**: the element that scrolls is the focusable, labelled region | same |
| A11Y-768-03 | Medium | Transition analytics share chart: scrollable region not keyboard-focusable at 768 px | **Fixed in C.4** (`c1d1295`) | Transition QA sweep |

## C.6 defects (independent review of the C.5 cross-product reporting slice)

| ID | Severity | Summary | Status | Evidence |
|---|---|---|---|---|
| RPT-A | High (disclosure) | Annual generation counted site-months as contributors: 4 sites over 2 months passed a 5-site threshold (71.166 MWh released) | **Fixed in C.6.0**: distinct contributors per cell over the whole period | `c6-reporting-defects.test.ts` A; `disclosure.test.ts` |
| RPT-B | High (data scope) | Public charging indicators included sessions at restricted sites | **Fixed in C.6.0**: public sites only; definitions and scope say so | `c6-reporting-defects.test.ts` B (sessions and MWh) |
| RPT-C | High (disclosure) | A suppressed month could be reconstructed from the annual total and a separately requested month (420 − 354 − 62 = 4) | **Fixed in C.6.0**: fixed annual grid, release ledger, sticky, revision and complementary suppression; 3 organisations; dominance 75 % (demonstration defaults) | `c6-reporting-defects.test.ts` C; `disclosure.test.ts`; `c5-cross-product.test.ts` revision |
| RPT-D | Medium (concurrency) | Submission and revocation ran in separate transactions; a revocation in between could leave an open contribution relying on revoked consent | **Fixed in C.6.0**: one transaction with consent rows locked | `c6-consent-concurrency.test.ts` (PostgreSQL) |
| RPT-E | Low (disclosure) | Coverage metadata disclosed how many non-consenting organisations hold data | **Fixed in C.6.0**: consenting organisations only, for released totals | `c5-cross-product.test.ts` |
| RPT-F | Medium (found in C.6.0 work) | First version of the fix counted charging energy (MWh) as one record per year | **Fixed before commit** | `c6-reporting-defects.test.ts` B (MWh) |

## C.5 defects found by the workflow journeys (C.5.4)

| ID | Severity | Summary | Status | Evidence |
|---|---|---|---|---|
| JRN-A-01 | High (data integrity) | Nothing in Core moved a session to `interrupted` when the station's CSMS connection closed; the offline-recovery path existed but its entry state was only ever set by a test's SQL. A driver's session stayed "charging" with no data | **Fixed**: a `closed` connection event interrupts charging/suspended sessions on that charger (audited once); the later stop completes it at CSMS meter values | `csms.test.ts` (journey A; the 2.0.1 offline test now uses the real event) |
| JRN-B-01 | High (data integrity) | Work-order state changes were unchecked: a done order could be reopened (clearing `completed_at`), a cancelled order closed (clearing its alarm), and a closed order reassigned | **Fixed**: lifecycle in `@tropos/shared` (`WORK_ORDER_TRANSITIONS`), 409 on invalid moves, terminal states fixed, repeat submits are no-ops | `c5-journeys.test.ts` (journey B) |
| JRN-C-01 | Medium | Support cases had no explicit assignment: the first replier became the assignee implicitly; no reassignment, no assignee checks, no audit of who was assigned | **Fixed**: `POST /v1/support/cases/{id}/assign` (support staff of the case organisation only; assignee must handle support there; resolved cases fixed; audited; hidden from the reporter) | `c5-journeys.test.ts` (journey C) |
| JRN-D-01 | Medium | Failed jobs were only visible as counts; a platform administrator could not see which job failed or why before retrying. A non-numeric job id on retry reached the database | **Fixed**: `GET /v1/system/jobs` (platform admin; redacted errors; no payloads); retry validates the id (404) | `c5-journeys.test.ts` (journey D) |

## C.4 defects (detail in `phase-c4-defects.md`)

| ID | Severity | Summary | Status |
|---|---|---|---|
| CI-292 | Medium | Fragile regex assertion on serialised JSON | **Fixed** |
| C4-PD-01 | High | Restricted public-data values in admin ingestion diagnostics | **Fixed** |
| MRV-01 | High | Repeated system double counted | **Fixed** |
| MRV-02 | High | Technology totals without coverage in incomplete periods | **Fixed** |
| MRV-03 | High | Regional comparability declared without usable data | **Fixed** |
| MRV-04 | Low | Declared NDC baseline compatibility not stated | **Fixed** |
| GOV-01 | Medium | Transition CSV over ~64 KB refused despite the 2 MB limit | **Fixed** |
| A11Y-768-03 | Medium | Transition chart scroll region not focusable | **Fixed** |
| UX-C4-01 | Medium | Transition submission form overflowed on phones | **Fixed** |
| SAFE-01 | High | Archive racing a charge start | **Fixed** |
| SAFE-02 | Medium | Archive racing an assignment | **Fixed** |
| AUTH-C4-01 | Medium | Missing `email_verified` treated as verified | **Fixed** |
| DRV-C4-01 | Medium | Driver account load had no retry; one failed request left Home waiting (CI flake) | **Fixed** |
| ONB-01 | Gap | Jurisdiction onboarding needs developer SQL | **Closed in C.5.2** (API and UI; Transition invitations remain) |

## Decisions required from the owner

C.4 additions (detail in `phase-c4-transition-report.md` §11):
- **DEC-C4-01:** which identity provider is approved, and whether it implies `email_verified`.
- **DEC-C4-02:** whether a three-person rule is wanted for publication.
- **DEC-C4-03:** pilot jurisdiction, institutions and reporting boundaries.
- **DEC-C4-04:** methodology approval route; a national diesel factor.


| ID | Question | Current behaviour (unchanged) |
|---|---|---|
| POLICY-01 / C2-POL-01 | After a trial ends, should new registrations be refused (and with what grace)? | Allowed; the daily job alerts REAP. No automatic suspension; active sessions untouched |
| POLICY-02 (new) | Before REAP records a subscription, may an organisation add people beyond its first administrator? | **Refused** in enforce mode (first administrator allowed). Matches sites and assets, which already need a subscription. Change in `decideEntitlement` if the owner prefers otherwise |
| WORKFLOW-01 | Restricted nameplate registration for planned Energy sites | Planned-site equipment guard kept |
| C2-WF-02 | Host agreement and share provisioning as a customer workflow | Not implemented; statements are read and exported only |
| Commercial | Transition catalogue entry, prices, contract terms | Not invented. Catalogue has `gov_reporting` (Operations) only; Transition has no sellable plan entry yet |

## Workflow gaps and limits (carried)

| ID | Summary | Status |
|---|---|---|
| C2-QA-01 | No completed journeys for bulk import (now possible for vehicles), charging interruption/reconnect, maintenance lifecycle, case assignment, failed-job retry | **Closed in C.5.4** at API level (`c5-workflow-evidence-matrix.md`); four defects found and fixed (JRN-A-01, JRN-B-01, JRN-C-01, JRN-D-01). Browser journeys for these flows remain partial (see matrix) |
| EXT-* | Real SSO/MFA, invitation e-mail delivery, payment-provider settlement, OEM telematics, OCPP hardware, native devices, live NASA POWER / Open Charge Map / CARICOM pages | Blocked (external) |

## Preserved Replit corrections (do not regress)

These are covered by their existing tests:
- AB-SEC-01 (proxy destination and redirect refusal);
- AB-ENV-01, AB-ACCESS-01, AB-ENV-02;
- APP-01 to APP-04;
- C2-UI-01 to C2-UI-05.
