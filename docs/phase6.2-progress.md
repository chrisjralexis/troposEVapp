# Phase 6.2 progress: advanced energy intelligence, institutional reporting and financial operations

- **Branch:** `feature/tropos-phase6.2-intelligence`, created from `feature/tropos-phase6.1-integrity` at `1366353`. That commit's CI passed all four jobs (429 PostgreSQL API tests, 85 browser tests).
- **Draft PR:** against the Phase 6.1 branch (#12). Nothing is merged; `main` is untouched.
- **Resume:** read this file, then `git log --oneline 1366353..HEAD`. Start PostgreSQL 16 as in the README.

## Baseline (verified 3 Dec 2026)

- The local head matched `origin/feature/tropos-phase6.1-integrity` (`1366353`), with a clean tree.
- The suites that passed at Phase 6.1 close are the baseline (docs/phase6.1-completion-report.md §8).

## Workstreams

| # | Workstream (brief §) | Completion criteria | Status | Checkpoint |
|---|---|---|---|---|
| 1 | Release-manifest integrity (§3) | Findings reproduced as the app role; every new release has exactly one database-verified manifest; legacy handled explicitly | **Done** | WS1 commit |
| 2 | Monthly analytics (§4) | Series API and charts; complete / YTD / partial distinguished; gaps never zero; stocks never summed | Next | |
| 3 | Methodology governance and uncertainty, data-quality dashboard (§6–7) | Per-jurisdiction approvals, append-only, separation of duties; uncertainty fields with documented propagation | | |
| 4 | Submission templates and wizard (§8) | Per-jurisdiction templates; preview; workshop package | | |
| 5 | NDC and project intelligence (§5, §9) | Milestones, actions, policies; project stages and pipeline | | |
| 6 | Operations finance and reconciliation (§11) | Typed view models; reconciliation case workflow with an immutable history | | |
| 7 | Reports, Energy and Driver regressions, release docs, advisories (§10, §12–15) | | | |

## 1. Release-manifest integrity (§3): done

**All four findings reproduced** (`services/core-api/test/transition-release.test.ts`, as `tropos_app`):

| Finding | Reproduced as |
|---|---|
| Row hashes were recorded only for inputs of the published kind | A generation release recorded `rowsSha256: null` for its capacity and EV inputs |
| A dataset could be published without a manifest | Direct SQL as the publisher: state → published plus a decision row; it committed |
| A manifest could be forged later | A publisher inserted a manifest for a release that had none |
| A manifest was not checked against the database | Wrong period, another dataset's id and invented row hashes were all accepted; the stored hash was the application's |
| (Check) Newer methods substituted in historical retrieval | Not substituted: retrieval returns stored outputs. The report now also shows the outputs as issued (below) |

**Fixed in `database/migrations/0030_transition_release_integrity.sql`** (0029 is not edited):
- **`transition_rows_sha256()`:** the database computes each dataset's row hash over canonical jsonb.
- **Insert rule:** a manifest can be inserted **only in the transaction that publishes its dataset**. This is checked against the row's `xmin`, so neither the app role nor the owner can add one afterwards.
- **Content checks:**
  - the manifest names this dataset, version, period and jurisdiction;
  - its row hash equals the database's;
  - every input is a published dataset of the jurisdiction at the stated version, with a matching row hash;
  - the inputs include the dataset itself.
- **Stored hash:** the database computes it (`transition_manifest_sha256`) and ignores whatever the caller supplied.
- **Commit-time check:** a published or superseded dataset must have a manifest or be registered as **legacy**.
- **Legacy releases:** `transition_legacy_releases` is filled once by the migration for releases published before manifests existed, and is fixed afterwards. No manifest is reconstructed for them.

**Builder** (`services/core-api/src/services/transition-data.ts`, shared by the API and the seed), manifest schema `/2`. Each manifest records:
- every contributing dataset, with its row hash, evidence reference, source statement, synthetic flag and decision history;
- the electricity-system boundaries;
- method versions and factor versions;
- per-jurisdiction method approvals (filled in by WS3);
- the outputs with coverage detail, factor and uncertainty.

The seed now writes real manifests for its published fixtures.

**Reproduction and method versions:**
- `GET /v1/transition/releases/:id` re-checks the hash in the database and rebuilds the outputs from the recorded inputs, returning `reproduced`, `differs`, `inputs_changed`, `methods_changed` or `no_indicators`.
- When the methods have changed since issue, the stored outputs are authoritative and are **never recalculated with newer methods**.
- Legacy releases return `legacy: true` with the reason.
- The report card has `asIssued`: the latest release's outputs, each with its method, `sameMethod` and the live value.

**Evidence:**
- `transition-release` (7 tests) passes on PGlite and PostgreSQL 16; `transition` and `transition-integrity` still pass.
- **Upgrade drill:** a database built and seeded by `1366353` passed preflight, then 0030 registered its 10 published releases as legacy and created no manifests.
