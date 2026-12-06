# Development progress (continuity record)

**Read first:** `development-programme.md` (the brief), then this file, `consolidated-defect-register.md` and `remaining-developer-work.md`.

## Current position

| | |
|---|---|
| Branch | `feature/tropos-c4-transition-assurance` (draft PR stacked on #20) |
| Based on | `f49beb5` (C.3 tip) |
| Last completed | C.4.0–C.4.3 (see `phase-c4-defects.md`) |
| Next action | **C.4.4** public-data licensing review, then C.4.5 (Transition UI and accessibility, including A11Y-768-03) and C.4.6 (cross-ecosystem safeguards, Transition staging profile, full verification, report, PR) |

## Checkpoint C.4 (in progress, 6 December 2026)

| Microphase | Result | Commit |
|---|---|---|
| C.4.0 | CI-292 fragile assertion replaced by a structural detector. C4-PD-01 (restricted values in admin diagnostics) reproduced and fixed | `946d778` |
| C.4.1 | MRV-01, MRV-02 and MRV-03 reproduced and fixed | `17f6079` |
| C.4.2 | Methodology verification matrix (13 hand-calculated cases; mutation-checked); NDC baseline caveat | `a83ec25` |
| C.4.3 | Institutional journey and negative tests; GOV-01 (64 KB limit) reproduced and fixed; onboarding checklist | `5f4081f` |

**Checks at the C.4.3 commit:**
- `npm run check`: Core 599 + 2 skipped, shared 120, api-client 9, Driver 53.
- PostgreSQL (C.4 and Transition files): pass.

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
