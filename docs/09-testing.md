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
| Domain unit | `packages/shared/test` | 23 | Money and VAT split, pricing, state machines, compatibility, freshness, energy KPIs, RBAC, fixture integrity |
| Driver unit | `apps/driver/test` | 8 | Registry derivation and API mapping, connector selection, live history mapping (receipt numbers, unknown energy shown as "—"), issue routing |
| Operations server | `apps/operations/tests` | 7 | Static serving, strict CSP, dotfiles hidden, API proxy fails closed |
| API integration | `services/core-api/test` | 106 | Phase 1 suite plus Phase 2: organisation selection, invitations, deactivation and sign-out everywhere, MFA by `amr` (mock JWKS), versioned tariffs, commissioning, engine, gap-free receipts, outbox refunds, disputes, fleet readiness/costs/departments, host statements, energy assets, work orders, reports, 12 vendor adapters, **interoperability scenarios A–E**, OpenAPI contract |
| End-to-end | `tests/e2e` | 20 | Driver (demo; live charging; live refund request reaches the operator; live top-up changes the Core balance), Energy (portfolio, planned site with no data, equipment → work order → closure → ingestion with dedupe, client report, technician scope, axe), Operations (prototype intact, legacy console, tariff publish reflected for drivers, dispute refund, readiness and stale telemetry, design-sample labelling, demo mode, ministry with no personal data, axe) |

## Results — 30 Nov 2026 (this development environment)

| Run | Result |
|---|---|
| Secret scan | clean |
| Typecheck | all workspaces clean |
| Unit + API on PGlite | 144/144 passed (23 + 8 + 7 + 106) |
| API on **PostgreSQL 16**, non-superuser owner | 106/106 passed |
| Playwright e2e (Chromium) | 20/20 passed |
| Operations visual parity (27 views, demo mode) | 0.045–0.114% pixel difference, equal heights (`docs/evidence/operations-parity.json`) |
| Web builds (Operations, Energy) and Driver web export (demo + live) | succeed |
| `npm audit --omit=dev --audit-level=high` | 0 high/critical (3 moderate, minimatch via dev tooling) |

Phase 1 baseline (29 Nov): 82 unit/API, 47 on PostgreSQL, 9 e2e. Every Phase 1 test still passes. Two
e2e tests were updated for intended changes: the prototype URL moved to `/prototype/`, and Energy
site links are now the design's buttons, with 5 portfolio rows including the planned facility.

## Not executed (and why)

| Test | Reason |
|---|---|
| Native iOS/Android Driver builds and device tests | No macOS/Android toolchain or devices in this environment; web build only. Run with Expo Go/EAS |
| Expo SDK 57 documentation check for Driver changes | docs.expo.dev isn't reachable from this environment (DNS blocked). Driver changes were limited to React state and API calls; no new Expo APIs |
| Accessibility audit of the Driver | axe can't meaningfully audit the React Native web output; needs VoiceOver/TalkBack testing on devices |
| The 18 Operations prototype UAT cases | Manual by design (`apps/operations/docs/TEST-PLAN.md`); prototype unchanged |
| OIDC sign-in | No identity provider tenant yet (CORE-01) |
| Real chargers, inverters, vehicles, payments | Not authorised; simulated by design |
| Load/performance | Premature; add k6 for API & ingestion before Stage C |
| CI on GitHub | Workflow committed; first run happens on the pull request (results visible there) |
