# 16 · Testing procedures and results

## How to run

```sh
npm run check                       # secrets + typecheck (6 workspaces) + all unit/API tests (PGlite)
TEST_DATABASE_URL=postgres://owner:pass@host:5432/db npm test -w @tropos/core-api   # API on PostgreSQL (non-superuser!)
npm run e2e:prepare && npm run test:e2e                                             # browser end-to-end
```

## Suites

| Suite | Location | Tests | What it proves |
|---|---|---|---|
| Domain unit | `packages/shared/test` | 23 | Money rounding & exact VAT split, pricing (matches Driver history TX-90412: 38.4 kWh → EC$ 71.04), state machines, compatibility, freshness, energy KPIs incl. null PR without irradiance, RBAC (no one holds `energy.control`; aggregate roles can't read personal data), fixture integrity (22 sites, coordinates, canonical parishes, example.invalid emails, adapters in register) |
| Driver unit | `apps/driver/test` | 5 | Registry derivation, API→registry mapping, compatible connector selection, live registry replacement |
| Operations server | `apps/operations/tests` | 7 | Static serving, private files hidden, mutation refused, live console served, API proxy fails closed (502) |
| API integration | `services/core-api/test` | 47 | Session lifecycle with simulated OCPP; idempotency & conflicts; occupied/faulted/offline/incompatible/planned/restricted/declined paths; fleet-account charging; commands never inferring success; refunds bounded; **cross-tenant isolation (API and raw-SQL RLS)**; append-only audit; identity-table denial; national report leak scan & small-cell suppression; consent revocation erasure; input/size/header/rate-limit hardening; config production guards; energy generator determinism & energy balance; PR only with irradiance; injected fault detection; client/technician isolation; advisory-only recommendations; host revenue scoping; **OpenAPI contract** |
| End-to-end | `tests/e2e` | 9 | Driver demo build (disclosure, manual-vehicle SoC hidden, receipt reconciles), **Driver live build charging through the API** (phases, sandbox receipt, reconciled totals), Energy (portfolio, deep link/back, technician scope, axe), Operations (prototype intact, operator hard reset → audit log, ministry aggregates only, axe) |

## Results — 29 Nov 2026 (this development environment)

| Run | Result |
|---|---|
| Secret scan | 165 tracked files clean |
| Typecheck | 6/6 workspaces clean |
| Unit + API on PGlite | 82/82 passed (23 + 5 + 7 + 47) |
| API on **PostgreSQL 16.x**, non-superuser owner | 47/47 passed |
| Playwright e2e (Chromium) | 9/9 passed |
| `npm audit --omit=dev --audit-level=high` | 0 high/critical (3 moderate in dev tooling) |
| Driver web export (Expo SDK 57, monorepo) | Succeeds (demo + live builds) |

Manual verification: screenshots of Energy (desktop + 390 px), Driver demo vs live session/receipt, Operations live console (chargers, national report) were reviewed during development.

## Not executed (and why)

| Test | Reason |
|---|---|
| Native iOS/Android Driver builds and device tests | No macOS/Android toolchain or devices in this environment; web build only. Run with Expo Go/EAS |
| Accessibility audit of the Driver | axe can't meaningfully audit the React Native web output; needs VoiceOver/TalkBack testing on devices |
| The 18 Operations prototype UAT cases | Manual by design (`apps/operations/docs/TEST-PLAN.md`); prototype unchanged |
| OIDC sign-in | No identity provider tenant yet (CORE-01) |
| Real chargers, inverters, vehicles, payments | Not authorised; simulated by design |
| Load/performance | Premature; add k6 for API & ingestion before Stage C |
| CI on GitHub | Workflow committed; first run happens on the pull request (results visible there) |
