# Consolidated defect register

**Sources:**
- Replit phases A–C.2: `phase-c1-defects.md`, `phase-c2-defects.md`, `claude-core-remediation-handover.md`;
- Claude phases 6.x: the phase reports;
- this programme (C.2.2 onwards).

**Branch:** `feature/tropos-c2.2-core-remediation`, from handover `4144e5e`.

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

## Decisions required from the owner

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
| C2-QA-01 | No completed journeys for bulk import (now possible for vehicles), charging interruption/reconnect, maintenance lifecycle, case assignment, failed-job retry | Open: C.5 scope |
| EXT-* | Real SSO/MFA, invitation e-mail delivery, payment-provider settlement, OEM telematics, OCPP hardware, native devices, live NASA POWER / Open Charge Map / CARICOM pages | Blocked (external) |

## Preserved Replit corrections (do not regress)

These are covered by their existing tests:
- AB-SEC-01 (proxy destination and redirect refusal);
- AB-ENV-01, AB-ACCESS-01, AB-ENV-02;
- APP-01 to APP-04;
- C2-UI-01 to C2-UI-05.
