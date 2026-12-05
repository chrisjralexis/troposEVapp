# Phase 6.5 progress: data integrity, pilot safety, maintainability and release hardening

| | |
|---|---|
| **Branch** | `feature/tropos-phase6.5-pilot-safety`, from `adc7d21` (Phase 6.4 head; CI runs #202/#203 green) |
| **Draft PR** | to be opened against `feature/tropos-phase6.4-release-hardening` (stack: #1 … #15) |
| **Resuming** | start at the first checklist item not marked **Done**; every batch ends with a commit |

## Baseline (5 Dec 2026, verified)

| Item | State |
|---|---|
| Phase 6.4 head | `adc7d213219b9410afbba1bd97add2324e89fedc`; PR #15 open, draft, base `feature/tropos-phase6.3-handover` |
| Newer work | none on any branch; PRs #1–#15 open and in draft |
| CI | runs #202 (push) and #203 (PR) green on `adc7d21` |
| Tests at that commit (run in Phase 6.4 on the same code) | PostgreSQL 481/481 · browser 97/97 (CI mode) · PGlite 479 + 2 skipped |

## Prioritised checklist

| # | Pri | Item | Status |
|---|---|---|---|
| 1 | P0 | Operations: emissions per-period availability; no samples; no sample export; nullable plans; live export provenance | **Done** (batch 1) |
| 2 | P0 | Operations: session-wide expiry, late responses, actions paused while refreshing | **Done** (batch 1) |
| 3 | P0 | Energy: out-of-order loads, site/account switching, logout, metadata failure fail-safe | |
| 4 | P0 | Core: late/contradictory payment events — controlled resolution path | |
| 5 | P1 | Transition: system/utility completeness vs twelve months; empty periods | |
| 6 | P1 | Secret scanner reliability (child-process failures, merges, filenames, allowlist) | |
| 7 | P1 | Energy pilot: Conference site configuration, adapter contract, acceptance checklist | |
| 8 | P1 | Driver review (session, payment status, simulated labelling); native build commands | |
| 9 | P2 | Cross-ecosystem data flows doc; demo reset; release plan; docs; report | |

## 1–2. Operations data integrity and session security: done

**Defects confirmed in the code (before any change) and fixed:**

| Defect | Evidence | Fix |
|---|---|---|
| All four emissions periods shared one availability key (`settle('emissions', …)`); when the selected period failed, `if (r)` skipped the mapping and the **design's sample rows and sample submissions** stayed on screen | `live.ts` (Phase 6.4 code) | Key per period (`emissions.m`, `.q3`, `.y`, `.b`); a failed period shows "could not be loaded — not zero", no rows, no sample submissions; export refused; "Generate report" retries; the load time is shown with each period that loaded |
| In live mode, **Export CSV on 17 connected screens fell back to the design export**, downloading sample figures as a file that looked like Tropos Core data (for example emissions, grid, overviews, schedule, depot, energy) | `OpsApp.tsx` `designCsv()` fallback | Live tables for 7 more screens from the values on screen; every other screen refuses to export in live mode; every live export ends with a provenance line (source, profile, organisation, account, load time) and a status line when not current |
| `(d.plans as any[]).map` crashed the platform console when `/v1/plans` failed | `live.ts` | Empty list plus `plansUnavailable`; the notice names "plans" |
| A 401 cleared only the failing role. With one cookie session for every role (staging/production), **other roles' protected data stayed in memory and was shown again on switching back**, and a held answer could still be applied | browser test against the old code: operator data reappeared | `afterLoadFailure` (model/live-state.ts): 401 = session-wide clear, every role `unauthorised`, `LatestOnly.invalidateAll()` so late answers are discarded; 403 stays role-scoped |
| Refunds, charger commands, tariff publishing and replies stayed enabled while an explicit reload was running | `OpsApp.tsx` mapped `refreshing` to `current` | Paused while refreshing as well as stale |

**Tests (executed):**
- unit `apps/operations/tests/live-state.test.ts` (+3): session-wide expiry, role-scoped 403, `invalidateAll`;
- browser `operations.spec.ts` (+4, "Phase 6.5"): failed emissions period; live export provenance and refusal; unavailable plans; session expiry with a held late answer. **Run against the old code: the emissions, export and expiry tests fail; on the new code all pass.**
- Operations browser suite: 34/34.
