# Development progress (continuity record)

**Read first:** `development-programme.md` (the brief), then this file, `consolidated-defect-register.md` and `remaining-developer-work.md`.

## Current position

| | |
|---|---|
| Branch | `feature/tropos-c6-correctness` (draft PR stacked on #22) |
| Based on | `7678b33` (C.5 tip) |
| Last completed | **C.6** (C.6.0–C.6.5): see `phase-c6-report.md` and `phase-c6-checkpoint.md` |
| Authoritative current status | [`docs/00-current-status.md`](../00-current-status.md) |
| Next action | Owner review of the stacked pull requests (#20 → #21 → #22 → C.6); decisions listed in the C.6 report §9 |

## Checkpoint C.6 (7 December 2026)

| Microphase | Outcome | Commit |
|---|---|---|
| C.6.0 | Cross-product reporting defects A (distinct contributors), B (restricted sites) and C (differencing) reproduced and fixed; release ledger; consent expiry; locking for submission against revocation; PostgreSQL race tests | `b2a3b7b` |
| C.6.1 | Operations: support case panel (assign, stale-update 409, history, resolve), failed-jobs panel, charger maintenance (alarm → work order → close), interruption wording | `181c888` |
| C.6.2 | Transition institutional invitations (single use, expiry, revocation, separation of duties, Transition-only accounts) | `7fe4ad4` |
| C.6.3 | Reporting interfaces: Operations "Reporting to institutions"; Transition "Commercial contributions" | `834790d` |
| C.6.4 | Three commercial pilot pathways tested end to end; "Getting started" checklist; pilot pathways document | `6caec10` |
| C.6.5 | QA, dependency review, documentation consolidation, report | final commits |

## Checkpoint C.5 (7 December 2026)

| Microphase | Outcome | Commit |
|---|---|---|
| C.5.0–C.5.1 | Baseline; Energy accessibility A11Y-768-01/02 fixed | `e32585f` |
| C.5.2 | Transition onboarding API and UI (ONB-01) | `99f8b57` |
| C.5.3 | Docker container smoke with Transition enabled (CI) | `cee4d1a` |
| C.5.4 | Workflow journeys A–D; JRN-A-01, JRN-B-01, JRN-C-01, JRN-D-01 fixed | `decb0f2` |
| C.5.5 | Cross-product reporting slice (later corrected in C.6.0) | `a9a2ac0` |
| C.5.6–C.5.7 | Polish, QA, report (`phase-c5-report.md`), PR #22 | `1371883` … `7678b33` |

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

1. `git fetch origin feature/tropos-c6-correctness && git checkout feature/tropos-c6-correctness && npm ci`.
2. Start PostgreSQL for RLS runs, if available. In the cloud sessions:
   ```
   # only if it is NOT running (removing the pid file of a running server shuts it down):
   rm -f /var/lib/postgresql/tropos-test2/postmaster.pid
   su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /var/lib/postgresql/tropos-test2 -o '-p 55432 -k /tmp' -w start"
   ```
   Test URL: `postgres://tropos_owner:devpass@127.0.0.1:55432/tropos_test`.
3. Baseline: `npm run check`; both runners (exit 0 expected now); `CI=1 npx playwright test` after `npm run e2e:prepare`.
4. Continue from `phase-c6-report.md` §11 (recommended next phase), and update this file at each checkpoint.
