# Staging templates

These files describe a **staging** environment. Nothing here is provisioned, built in CI or
deployed. Provisioning paid infrastructure, publishing services and choosing a host all need
REAP's approval (see `docs/17-release-gates.md`, gate D).

| File | Purpose |
|---|---|
| `Dockerfile` | One image for the Core API and the Operations server (non-root user, Node 22). Energy builds to static files in `apps/energy/dist`. |
| `compose.staging.yml` | Reference topology: PostgreSQL 16 (with a non-superuser owner, so RLS applies), the API, and Operations. |

The API refuses unsafe settings at start-up:

- Staging and production refuse `AUTH_MODE=dev`, a missing `DATABASE_URL`, a weak `SESSION_SECRET`,
  an in-memory rate limiter and a sign-in limit above 60/min.
- Production also refuses `SIMULATION=on`, `AUTO_SEED=on` and a weak `PAYMENT_WEBHOOK_SECRET`.
- OIDC requires `OIDC_ISSUER` and `OIDC_JWKS_URL`.
- `scripts/staging-smoke.mjs` checks these guards end to end (CI runs it on PostgreSQL).

Full procedure: `docs/20-environments.md`. The compose file runs a one-shot `migrate` service before
the API. The image has not been built in the development session (no Docker daemon there).

Secrets (`POSTGRES_PASSWORD`, `SESSION_SECRET`, `PAYMENT_WEBHOOK_SECRET`, S3 keys, vendor keys) belong in the host's secret store,
never in a committed file. `scripts/check-secrets.mjs` blocks common secret patterns in CI.

**REAP owns** the source code, data, infrastructure accounts and IP. Any staging host must be
registered under REAP-controlled accounts, with REAP holding the admin credentials.
