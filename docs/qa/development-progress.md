# Development progress (continuity record)

**Read first:** `development-programme.md` (the brief), then this file, `consolidated-defect-register.md` and `remaining-developer-work.md`.

## Current position

| | |
|---|---|
| Branch | `feature/tropos-c3-driver` (draft PR stacked on `feature/tropos-c2.2-core-remediation`, PR #19) |
| Based on | `137d762` (C.2.2 tip) |
| Last completed | **C.3** (A–E): see `phase-c3-driver-report.md` and `phase-c3-defects.md` |
| Next action | **C.4 Transition assessment.** Start with A11Y-768-03 (Transition, found in C.3). Expo v57 docs still unreachable (proxy); native Driver work waits for a session that can read them |

## Checkpoint C.2.2 (6 December 2026)

| Microphase | Result | Commit |
|---|---|---|
| Baseline | Handover verified; runners reproduced exactly: C.1 50 pass, 4 issues, 1 review; C.2 131 pass, 4 issues, 1 blocked, 1 review (after the harness folder fix) | — |
| C.2.2A C2-FIN-01 | Fixed (0042 own-row read policies) | `6543956` |
| C.2.2B licensing (6 defects) | Fixed (feature rights, site, asset and seat guards; first-administrator rule) | `5fe7ce8` |
| C.2.2C DATA-01 | Fixed (`simulated` provenance in the shared calculator) | `454bccd` |
| C.2.2D C2-WF-01 | Fixed (fleet register, edit, archive, CSV; Operations panels; harness uses the API) | `7a01247` |
| C.2.2E security | No open reproduced security defects from QA. The licence bypasses (access control) are fixed above. Verification below | this commit |

### Exact results at the end of C.2.2

| Check | Command | Result |
|---|---|---|
| Full repository check | `git add -A && npm run check` | Pass: Core 570 + 2 skipped (PGlite); shared 99; api-client 9; Driver 50; scripts and docs checks pass |
| Core on PostgreSQL 16 (RLS as non-superuser, pooled concurrent connections) | `TEST_DATABASE_URL=… npx vitest run` (services/core-api) | **571 passed, 1 skipped** (the two-database restore test runs on PGlite only) |
| Proxy and port regressions (Replit AB-SEC-01, AB-ENV-02) | `node --test scripts/tests/proxy-origin.test.mjs scripts/tests/replit-ports.test.mjs` | 28/28 |
| C.1 runner | `tsx scripts/qa/phase-c1-core.mts` | **55 pass, 0 issue, 1 review** (exit 0) |
| C.2 runner | `tsx scripts/qa/phase-c2-operations.mts` | **137 pass, 0 issue, 0 blocked, 1 review** (exit 0) |
| Browser (targeted) | Playwright: Operations C.2.2D fleet registration; Phase 6.7.3 public charging | Pass |
| Full browser suite | `npm run e2e:prepare && CI=1 npx playwright test` | **Not rerun in C.2.2.** Run at the start of C.3 or C.5 |

**The two remaining review items are owner decisions, not defects:**
- trial expiry (POLICY-01);
- adding users before a subscription is recorded (POLICY-02).

### Commercial readiness gates

| Gate | State |
|---|---|
| Licensed quantities and product rights enforced at every creation route (sites, chargers, vehicles, assets, users), concurrency-safe | **Met** (PGlite and PostgreSQL tests) |
| Customer self-service fleet onboarding without SQL | **Met** (API, CSV, Operations UI) |
| Wallet and payment integrity for invited drivers | **Met** (one credit, readable, no cross-user access) |
| Provenance never overstated (synthetic vs measured) | **Met** for Energy KPIs, reports and CSV |
| Trial and pre-subscription policy | **Owner decision** |
| Real identity provider, payments, chargers, e-mail | **Blocked** (external; see remaining work A1–A4) |
| Closed-beta or production readiness | **Not claimed** |

## Checkpoint C.3 (6 December 2026)

| Microphase | Result | Commit |
|---|---|---|
| C.3A | CI fixes (DRV-01, Docker, e2e); FLT-01/02/03; **INV-01 and INV-02 (High, security)** reproduced and fixed | `f64a352` |
| C.3B–E | Charging eligibility tests; DRV-02 analytics provenance; A11Y-C3-01/02; sweep extended to 17 Driver screens at 5 widths; inventory, native readiness and report | next commit |

**Exact results:**
- `npm run check`: Core 583 + 2 skipped, shared 99, api-client 9, Driver 53.
- PostgreSQL: 581 + 1 skipped (full suite), plus C.3 files 21/21.
- Browser: 178 passed, 4 skipped.
- Driver sweep at 320–768: 0 findings.
- Runners: C.1 55/0/1 and C.2 137/0/1.

Details are in the report, section 8.

## How to resume

1. `git fetch origin feature/tropos-c3-driver && git checkout feature/tropos-c3-driver && npm ci`.
2. Start PostgreSQL for RLS runs, if available. In the cloud sessions:
   ```
   # only if it is NOT running (removing the pid file of a running server shuts it down):
   rm -f /var/lib/postgresql/tropos-test2/postmaster.pid
   su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /var/lib/postgresql/tropos-test2 -o '-p 55432 -k /tmp' -w start"
   ```
   Test URL: `postgres://tropos_owner:devpass@127.0.0.1:55432/tropos_test`.
3. Baseline: `npm run check`; both runners (exit 0 expected now); `CI=1 npx playwright test` after `npm run e2e:prepare`.
4. Continue with C.4 per `development-programme.md`, and update this file at each checkpoint.
