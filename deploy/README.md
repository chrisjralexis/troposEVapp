# Staging templates

These files describe a **staging** environment. Nothing here is provisioned, built in CI or
deployed. Provisioning paid infrastructure, publishing services and choosing a host all need
REAP's approval (see `docs/17-release-gates.md`, gate D).

| File | Purpose |
|---|---|
| `Dockerfile` | One image for the Core API and the Operations server (non-root user, Node 22). Energy builds to static files in `apps/energy/dist`. |
| `compose.staging.yml` | Reference topology: PostgreSQL 16 (with a non-superuser owner, so RLS applies), the API, and Operations. |

The API refuses unsafe settings at start-up:

- `TROPOS_ENV=production` refuses `AUTH_MODE=dev`, `SIMULATION=on` and a missing `DATABASE_URL`.
- Staging with dev auth requires a strong `DEV_AUTH_SECRET`.
- OIDC requires `OIDC_ISSUER` and `OIDC_JWKS_URL`.

Secrets (`POSTGRES_PASSWORD`, OIDC settings, `DEV_AUTH_SECRET`) belong in the host's secret store,
never in a committed file. `scripts/check-secrets.mjs` blocks common secret patterns in CI.

**REAP owns** the source code, data, infrastructure accounts and IP. Any staging host must be
registered under REAP-controlled accounts, with REAP holding the admin credentials.
