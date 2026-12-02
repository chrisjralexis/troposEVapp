# Tropos — Caribbean energy & mobility platform (REAP Ltd.)

Monorepo for the Tropos ecosystem: **Driver** (EV charging app), **Operations**
(charging network, fleet, enterprise, government), **Energy** (renewable asset
monitoring) and **Tropos Core** (the shared backend).

> **Status: development sandbox.** All data is synthetic. Chargers, payments,
> vehicle telematics and inverter feeds are *simulated*. Nothing here is
> connected to real equipment or money. See the
> [feature-readiness matrix](docs/10-readiness-matrix.md).

| Path | What | Run |
|---|---|---|
| `apps/driver` | Tropos Driver — Expo SDK 57 / React Native 0.86 (iOS, Android, web) | `npm run dev:driver` |
| `apps/operations` | Tropos Operations — API-backed console for operators, fleets, organisations, ministry, site owners and platform admins | `npm run dev:operations` |
| `apps/energy` | Tropos Energy — solar and storage asset management (Vite/React) | `npm run dev:energy` |
| `services/core-api` | Tropos Core API — Node 22, Hono, PostgreSQL/PGlite | `npm run dev:api` |
| `packages/shared` | Domain model, validation, units, RBAC, methodologies, fixtures | — |
| `packages/api-client` | Typed client used by every app | — |
| `packages/design-tokens` | Brand tokens shared by mobile and web | — |
| `database/migrations` | PostgreSQL schema with row-level security | `npm run db:migrate` |
| `docs/` | Developer onboarding package | start at [docs/README.md](docs/README.md) |

## Quick start

```sh
nvm use 22            # Node 22+
npm install
npm run demo          # everything: open http://localhost:3000/start.html (Tropos Experience Centre)
npm run dev           # Core API :4000 · Energy :5174 · Operations :3000 (no Driver)
npm run dev:driver    # Driver in the browser (demo data); see docs/08-setup.md for devices
```

No database needed for development: the API runs on embedded **PGlite** (real
Postgres compiled to WASM) and seeds synthetic data on start. Set
`DATABASE_URL` to use PostgreSQL.

Sandbox sign-in uses synthetic accounts such as `operator@example.invalid`,
`energy.manager@example.invalid`, `ministry@example.invalid` (full list in
[docs/04-api.md](docs/04-api.md#sandbox-accounts)).

## Quality gates

```sh
npm run check         # secret scan + typecheck (6 workspaces) + unit/API tests
npm run e2e:prepare   # build Driver web (demo + live)
npm run test:e2e      # Playwright: Driver, Energy, Operations, accessibility
```

CI (`.github/workflows/ci.yml`) runs all of the above, plus the API suite on
PostgreSQL 16 as a non-superuser so row-level security is genuinely enforced.

## Ground rules

1. `main` is protected; work on feature branches with reviewed PRs.
2. Never commit secrets, `.env`, real customer/driver/energy data, or the
   confidential business case.
3. Never display a reading without its source and freshness; unknown is "—".
4. No real charger, inverter, battery, vehicle or payment connection without a
   written, authorised integration-test plan (see [docs/06-integrations.md](docs/06-integrations.md)).
5. Equipment control (`energy.control`) is disabled platform-wide by design.
