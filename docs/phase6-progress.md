# Phase 6 · Progress checkpoint

- **Branch:** `feature/tropos-phase6-pilot-transition`, from RC-1 `15e89c5` (Phase 5.5 head, draft PR #10).
- **Draft PR:** see §PR below.
- **Main:** untouched; nothing merged, retargeted or force-pushed.

**Session priority (per brief):** Phase 6A (infrastructure and Energy pilot), then the foundations of Phase 6T (Tropos Transition). Phases 6B and 6C are prepared, not activated.

## Workstreams

| # | Workstream | Completion criteria | Status |
|---|---|---|---|
| 1 | Release consolidation | Ancestry and CI verified; migration preflight script tested on real data; rollback compatibility documented; dependency advisories triaged; RC checklist (docs/66) | **Done** |
| 2 | Infrastructure and deployment readiness | Provider decision matrix; staging and `energy_production` env templates; safe verification scripts for real-account services; fail-safe config tests; deploy and rollback workflow | Pending |
| 3 | Data-integrity findings | Each finding reproduced by a failing test before the fix; institutional reports exclude synthetic data; no hard-coded provenance; no silent factor fallback; missing never zero; ambiguous money and charger outcomes never auto-retried | Pending |
| 4 | Energy pilot | Owner onboarding workflow end to end; warranty records; revision history; monthly client report; acknowledgement and dispute; 4-week pilot programme document | Pending |
| 5 | REAP St Andrew facility and Huawei | Facility recorded as planned (not commissioned), separate from synthetic assets; connector review (quota, backfill, rotation, failure monitoring); 14-day ±2 % validation plan; SmartLogger alternative | Pending |
| 6 | Operations architecture | First extractions from `OpsApp.tsx` behind tests; CitrineOS hardware-in-the-loop suite prepared (not run) | Pending |
| 7 | Driver preparation | Native readiness review; TestFlight and Android internal-testing procedure | Pending |
| 8 | Tropos Transition MVP | `transition_mrv` capability (off by default); `/v1/transition` API (country dashboard, register, NDC targets, CSV submissions, review → publish workflow, approved reports); jurisdiction isolation with negative tests; `apps/transition` | Pending |
| 9 | Experience Centre | Four platforms plus Core administration; five guided journeys; `npm run demo` and demo smoke pass | Pending |
| 10 | Handover, report, PR | Architecture, costs, risks, Transition specification, Grenada pilot concept, CARICOM roadmap; completion report; CI green | Pending |

## 1 · Release consolidation: done

**Baseline (3 Dec 2026):**
- Core 366/366 on PostgreSQL 16 with RLS;
- CI green on `15e89c5` in all four jobs;
- migrations 0001–0025;
- `npm audit`: 3 moderate (build-time Expo tooling), 0 high or critical.

**Delivered:**
- `scripts/upgrade-preflight.mjs` (`npm run db:preflight -- <url>`): read-only, exit code 1 on conflicts.
- `docs/66-release-candidate.md`: RC-1 definition, release strategy, upgrade and recovery, rollback compatibility of 0021–0025, dependency decision, reviewer checklist.

**Evidence:** preflight on a Phase 5.4 database with an injected duplicate:
- the preflight reported FAIL and exited 1;
- the migration failed and rolled back completely;
- after the duplicate was resolved, the preflight passed and the upgrade applied 0021–0025;
- the preflight then reported the check as enforced (SKIP).

## External dependencies (cannot be completed in code)

- REAP accounts: hosting, managed PostgreSQL, object storage, IdP, secret manager, alerting, error reporting, Apple and Google developer accounts.
- Huawei FusionSolar API credentials (read-only) and REAP facility commissioning data.
- Counsel (privacy notice, client agreements); accountant (tax invoices); penetration-test vendor.
- For Tropos Transition: any government, utility or regulator data agreement. Until one exists, all Transition data is synthetic and labelled.

## How to resume

- Start PostgreSQL:

  ```
  rm -f /var/lib/postgresql/tropos-test2/postmaster.pid
  su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /var/lib/postgresql/tropos-test2 -l /var/lib/postgresql/pg.log -o '-p 55432 -k /tmp' -w start"
  ```

- Gate: `git add -A && npm run check`.
- Core on PostgreSQL: `cd services/core-api && TEST_DATABASE_URL=postgres://tropos_owner:devpass@127.0.0.1:55432/tropos_test npx vitest run --no-file-parallelism`.
- Browser tests: `npm run e2e:prepare && npx playwright test --trace off`.
- **Next action:** workstream 3. Write failing tests in `services/core-api/test/report-integrity.test.ts` for:
  - simulated data labelled `measured` or `reported` in `/v1/reports/national` and `/v1/reports/emissions`;
  - the hard-coded `simulated: true` and `source: 'measured'` in `/v1/energy/sites`;
  - `avoidedKgCo2` and specific yield of 0 for a site without data;
  - the silent emission-factor fallback;
  - portfolio vs site periods for a site in another zone.
