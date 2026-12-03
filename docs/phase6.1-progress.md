# Phase 6.1 progress: institutional data integrity, pilot hardening and architecture consolidation

- **Branch:** `feature/tropos-phase6.1-integrity`, created from `feature/tropos-phase6-pilot-transition` at `f627591` (draft PR #11). Nothing is merged; `main` is untouched.
- **Resume:** read this file, then `git log --oneline f627591..HEAD`. Start PostgreSQL 16 (README, "Local PostgreSQL") and run the suites named in each workstream.

## 0. Starting state (verified 3 Dec 2026)

- `f627591` is the head of the Phase 6 branch, and CI passed on both of its runs (4 jobs each).
- **Browser test count, 80 locally vs 79 in CI.** It's the same 80 tests in both places:
  - CI run 47051079488: 80 passed.
  - CI run 47051084971: 79 passed and **1 flaky**. `transition.spec.ts:11` failed once and passed on retry.
  - Cause: a strict-mode locator. `getByRole('note').filter({hasText: 'Synthetic demonstration data'})` matched the page banner and, once the dashboard data arrived, the data-basis note as well. So the test failed whenever the data loaded before the assertion ran.
  - Fixed: the test now targets the banner itself (`.banner[role=note]`). No assertion was weakened.

## Workstreams

| # | Workstream (brief §) | Completion criteria | Status | Checkpoint |
|---|---|---|---|---|
| 1 | Transition database integrity (§3) | Each defect reproduced as a failing test under the app role, then fixed in a new migration. PostgreSQL 16 and PGlite green | **Done** | this commit |
| 2 | Indicator coverage and methodology register (§4–5) | The 10 mandatory scenarios are tests; a coverage structure for every indicator; supply share separate from generation share; draft/approved/retired versions | Next | |
| 3 | Periods, NDC, release manifest (§6–8) | Strict periods; stock vs flow; NDC validation and progress; reproducible manifest; concurrency tests | | |
| 4 | Transition UI hardening (§9) | No stale responses; authentication fails closed; coverage and version shown | | |
| 5 | Operations extraction (§10) | Session and charger view models extracted, with tests | | |
| 6 | Energy, Core and Driver regressions (§11–12) | Targeted regressions run and recorded | | |
| 7 | Experience Centre, screenshots, acceptance, report, PR (§13–16) | | | |

## 1. Transition database integrity (§3): done

**Reproduced.** All tests are in `services/core-api/test/transition-integrity.test.ts`. They run as the non-superuser `tropos_app` role under RLS, through `db.tx`, and not only through the API. Against migration 0027, 10 of the 12 initial cases failed:

| Finding | Reproduction (app role unless stated) |
|---|---|
| Rows could be inserted into published datasets | Observation, project and NDC rows inserted into `tds_gd_gen_2025`, `tds_gd_proj_2025` and `tds_gd_ndc_2025` |
| Approved metadata was editable | A publisher changed `title`, `evidence_ref`, `validation`, `agency_id`, `supersedes_id` and `created_at` on a published dataset |
| Deletion was possible on the owner path; decisions were editable | The owner deleted observations and rewrote `transition_reviews` |
| A dataset could be inserted already published | Inserted with state `published` or `approved`, a forged version, a forged supersession or another series key |
| The workflow could be bypassed | A reviewer set `published` directly; a publisher approved an unreviewed dataset; a release was withdrawn with no replacement |
| Fake decisions could be recorded | A viewer inserted an "approved by publisher" record |
| Rows could cross jurisdictions | A GD row went into an XA dataset; an XA system was used in a GD dataset (FK checks ignore RLS) |
| A contributor could act for another agency | A dataset was inserted for the ministry by a utility contributor, for XA, and with another user as submitter |
| Visibility was not limited by agency | A statistics-office contributor could see the utility's unpublished revision |
| Synthetic flags were inconsistent | A submission marked real was accepted with `simulated` rows. Real and synthetic data could share a jurisdiction |

**Fixed in `database/migrations/0028_transition_integrity.sql`** (0027 is not edited):

- **Composite foreign keys.** Every observation, project, NDC and review row must share its dataset's jurisdiction. Every referenced system and agency must belong to that same jurisdiction.
- **Dataset trigger:**
  - Insert only as `submitted`, with the next version and no supersession.
  - Every column except `state` and `supersedes_id` is immutable, in every state.
  - Only the permitted transitions are allowed.
  - Publication is refused if a newer version is already published (stale publication).
  - A revision must name the release it supersedes.
  - A release can be superseded only by an approved newer version.
  - Deletion is refused for every role.
- **Commit-time constraint trigger:** every state reached has a matching decision record, and a superseded release has a published successor.
- **Child-row trigger:**
  - Rows are insert-only, and only while their dataset is `submitted`.
  - Under the app role, only the submitter can insert them.
  - The kind and metric must match the dataset.
  - The row's period must equal the dataset's period (one granularity per dataset).
  - No `simulated` rows in a non-synthetic dataset.
- **Decision history:** append-only. Each entry must match the transition that actually happened, and under the app role it must be the actor's own entry, with a role the actor holds.
- **Role rules under the app role:**
  - a reviewer reviews;
  - a reviewer or a publisher returns;
  - a publisher approves, publishes and supersedes;
  - nobody decides on their own submission;
  - **the reviewer of a dataset cannot also approve it** (four eyes).
- **RLS:**
  - Unpublished submissions are visible to national reviewers and publishers, and to contributors **of the submitting agency only**.
  - A contributor inserts only as themselves, for their own agency, in state `submitted`.
  - `DELETE` and `TRUNCATE` are revoked explicitly.
- **Demonstration jurisdictions.** A new `transition_jurisdictions.demonstration` flag, set by the owner and not by the submitter. The database requires `dataset.synthetic = jurisdiction.demonstration`. Synthetic data therefore cannot enter a real jurisdiction's release, and data in a demonstration jurisdiction cannot be labelled real.
- **Upgrade guard.** The migration refuses to run, rather than guess, if existing data already breaks these rules.

**API changes (`services/core-api/src/modules/transition.ts`):**
- Submission follows the database state machine (submitted → rows → validated).
- Synthetic must match the jurisdiction (409).
- Simulated rows in a real submission fail validation (422).
- Publication locks the whole series in version order, then refuses stale versions.
- Approving after reviewing is refused.
- Database rule violations become 409 or 403, not 500.

**Found while testing, fixed:** concurrent publication on PostgreSQL deadlocked. Each request locked its own row and then the series. The series is now locked first, in version order. The test passed 3 times in a row on PostgreSQL 16.

**Fixtures:**
- Three contributors were added: regulator, statistics office and ministry data officers. Each demo dataset is now submitted by a contributor of its own agency; previously the utility officer submitted the regulator's and ministry's datasets.
- The seed walks the same state machine.

**Evidence:**
- `transition-integrity` has 17 tests, including 4 concurrency tests: simultaneous submissions, competing publication, stale publication, and reviewer-then-approver.
- These 17 plus `transition` (15) pass on PGlite, and on PostgreSQL 16 three times in a row.
- One probe found no leak: Transition accounts see no sessions, payments, wallets, Energy sites or intervals, vehicles or private charging sites. Public charging sites and tenant names are readable by design, because the public charger map uses them.
