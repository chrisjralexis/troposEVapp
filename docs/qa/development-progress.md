# Development progress (continuity record)

**Read first:** `development-programme.md` (the brief), then this file, `consolidated-defect-register.md` and `remaining-developer-work.md`.

## Current position

| | |
|---|---|
| Branch | `feature/tropos-c2.2-core-remediation` (draft PR against `feature/tropos-phase6.7-public-data`) |
| Based on | Replit handover `4144e5e` (one commit on top of `6c85ae9`, Phase 6.7 tip); SHA verified |
| Last completed | **C.2.2** (A–E) |
| Next action | **C.3 Driver assessment.** First try to read https://docs.expo.dev/versions/v57.0.0/ (AGENTS.md); it was unreachable from the cloud sessions so far. If still unreachable, record that and limit Driver changes to primitives already in the code |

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

## How to resume

1. `git fetch origin feature/tropos-c2.2-core-remediation && git checkout feature/tropos-c2.2-core-remediation && npm ci`.
2. Start PostgreSQL for RLS runs, if available. In the cloud sessions:
   ```
   rm -f /var/lib/postgresql/tropos-test2/postmaster.pid
   su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /var/lib/postgresql/tropos-test2 -o '-p 55432 -k /tmp' -w start"
   ```
   Test URL: `postgres://tropos_owner:devpass@127.0.0.1:55432/tropos_test`.
3. Baseline: `npm run check`; both runners (exit 0 expected now); `CI=1 npx playwright test` after `npm run e2e:prepare`.
4. Continue with C.3 per `development-programme.md`, and update this file at each checkpoint.
