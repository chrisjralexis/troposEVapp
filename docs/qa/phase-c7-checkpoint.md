# Phase C.7 checkpoint: security remediation, identity assurance and pilot readiness

**Purpose:** let another session resume C.7 exactly where it stopped. Update this file with every commit.

## C.7.0 baseline (7 December 2026)

| Item | State |
|---|---|
| Base | `feature/tropos-c6-correctness` at `ff438bf609c94516f9df91165f6c994ac876ba12` |
| C.7 branch | `feature/tropos-c7-pilot-assurance`, created from `ff438bf`. No earlier C.7 branch, PR or local work existed |
| PR stack | #1 → main, then each phase's draft PR on its predecessor … #22 (C.5) → #23 (C.6, draft). The C.7 draft PR targets `feature/tropos-c6-correctness`. Nothing is merged into `main` |
| Latest CI | Run 47819191611 on `ff438bf`: all 6 jobs passed (PGlite, PostgreSQL 16 RLS, browser e2e, cross-browser, Docker staging smoke, Docker Transition smoke) |
| Uncommitted work at start | None |
| Baseline local results (C.6 report) | Core 656 passed / 5 skipped (PGlite); PostgreSQL 660 / 1 skipped; Chromium e2e 190 / 4 skipped; QA sweep 0 findings |
| Outstanding defects at start | C7-01 to C7-06 (this brief), plus the carried register (`consolidated-defect-register.md`) |
| Open owner decisions | DEC-C5-01/02/03, DEC-C6-01/02, DEC-C4-01..04, POLICY-01/02 |
| External dependencies | The 10 in `00-current-status.md`, unchanged at start |

## Progress

| Step | State | Commit | Evidence |
|---|---|---|---|
| C.7.0 baseline | Done | `f812db9` | This file |
| C.7.1 C7-01 revision disclosure | Done | `f812db9` | Reproduced (A 30→35, B 80→86, C 80→92 all published on C.6). `c7-disclosure-adversarial.test.ts` (27 tests); `disclosure.test.ts` tightened |
| C.7.1 C7-05 consent expiry in review | Done | `f812db9` | Reproduced (review after expiry returned 200). `c7-consent-review.test.ts`; PostgreSQL race passes |
| C.7.1 C7-06 metadata | Done | `f812db9` | Linked-indicator leak reproduced (test fails with the linked check off). `c7-metadata-disclosure.test.ts` |
| C.7.2 OIDC institutional onboarding (C7-02/03/04, plus C7-07 found) | Done | (this commit) | `c7-transition-oidc.test.ts` (PGlite and PostgreSQL); `tests/e2e-oidc` (3 browser tests, `npm run test:e2e:oidc`, added to the CI e2e job); `c7-identity-invitation-evidence.md` |
| C.7.3 transactional communications | Next | | |
| C.7.4 Energy reporting consent UI | Pending | | |
| C.7.5 identity and journey review | Pending | | |
| C.7.6 staging preparation | Pending | | |
| C.7.7 integration and pilot packages | Pending | | |
| C.7.8 regression verification | Pending | | |
| Handover docs, PR, CI | Pending | | |

## How to resume

1. `git fetch origin feature/tropos-c7-pilot-assurance && git checkout feature/tropos-c7-pilot-assurance`
2. `npm ci && npm run check`
3. For PostgreSQL: start PostgreSQL 16 and create a non-superuser owner (`docs/handbook/04-local-setup.md` §4.7). Then run `TEST_DATABASE_URL=postgres://tropos_owner:devpass@localhost:5432/tropos_test npx vitest run --root services/core-api`.
4. Continue at the first row above that is not Done.

## Decisions taken in C.7 (engineering, reversible)

- **Revision mode `frozen` is the default** (`CONTRIBUTION_REVISIONS`). `assessed` exists and is tested, but it is not an approved method.
- **One outward status, `withheld`,** replaces `no_consent`, `no_data`, `suppressed` and `withheld_revision` in institutional responses. The specific cause is recorded in the audit trail.
- **Lapsed consent withdraws open contributions on read or decision.** Accepted ones are untouched and flagged. DEC-C7-03 covers what happens to them.
