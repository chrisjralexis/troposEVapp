# Development progress (continuity record)

**Read first:** `development-programme.md` (the brief), then this file, `consolidated-defect-register.md` and `remaining-developer-work.md`.

## Current position

| | |
|---|---|
| Branch | `feature/tropos-c4-transition-assurance` (draft PR stacked on #20) |
| Based on | `f49beb5` (C.3 tip) |
| Last completed | **C.4** (C.4.0–C.4.6): see `phase-c4-transition-report.md` |
| Next action | Confirm the final CI run is green on the draft PR, then **C.5** (scope in the C.4 report §14) |

## Checkpoint C.4 (6–7 December 2026)

| Microphase | Result | Commit |
|---|---|---|
| C.4.0 | CI-292 fragile assertion replaced by a structural detector. C4-PD-01 (restricted values in admin diagnostics) reproduced and fixed | `946d778` |
| C.4.1 | MRV-01, MRV-02 and MRV-03 reproduced and fixed | `17f6079` |
| C.4.2 | Methodology verification matrix (13 hand-calculated cases; mutation-checked); NDC baseline caveat | `a83ec25` |
| C.4.3 | Institutional journey and negative tests; GOV-01 (64 KB limit) reproduced and fixed; onboarding checklist | `5f4081f` |
| C.4.4 | Restricted public data checked for every product's users and routes; licensing review (no status changed; licence pages unreachable) | `1a04074` |
| C.4.5 | A11Y-768-03 and UX-C4-01 fixed; Transition sweep 0 findings at 8 widths and 5 roles | `c1d1295` |
| C.4.6 | SAFE-01/02 reproduced on PostgreSQL and fixed; `email_verified` fails closed; Transition staging profile and smoke | `c35a28b` |

**Checks at `c35a28b`:**
- `npm run check`: Core 603 + 2 skipped, shared 120, api-client 9, Driver 53.
- PostgreSQL 16: 604 + 1 skipped.
- Staging smoke (including Transition): pass.
- Backup → restore → verify: pass.
- Runners: C.1 55/0/1 and C.2 137/0/1.
- `npm audit`: 3 moderate (Expo toolchain, carried).

- Full browser suite (Chromium): 180 passed, 4 skipped, 0 failed.

CI results are recorded in the PR and in the report.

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
