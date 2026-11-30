# 18 · Branches and merge sequence

No branch is merged without REAP's explicit approval. `main` is never pushed to directly.

| Order | Branch | PR | Contents | Base |
|---|---|---|---|---|
| 1 | `feature/tropos-ecosystem-foundation` | #1 (draft) | Phase 1: monorepo, Core API, shared model, Energy foundation, Driver live mode, Ops live console, CI | `main` |
| 2 | `feature/tropos-ecosystem-beta-readiness` | #2 (draft) | Phase 2: Operations React port wired to Core, Energy design and asset management, Driver journeys and state hooks, Core beta-readiness API, interop scenarios A–E, security pack, staging templates | `feature/tropos-ecosystem-foundation` |
| 3 | `feature/tropos-closed-beta-readiness` | #3 (draft) | Phase 3: auth/sessions/MFA, observability, jobs, privacy, remaining Operations screens, Energy completion, Driver live features + EAS config, payments/vendor/telematics integration readiness, security review, handover docs | `feature/tropos-ecosystem-beta-readiness` |

The Phase 2 branch is stacked on the Phase 1 branch, so PR 2 shows only Phase 2 changes.

## Recommended sequence

1. Review and approve **PR #1**, then merge it into `main` (squash or merge commit, as REAP prefers).
2. Retarget **PR 2** from `feature/tropos-ecosystem-foundation` to `main`. If #1 was squashed, rebase
   the Phase 2 branch onto the new `main` first. A force-with-lease push is acceptable then, because
   the branch only contains already-reviewed history plus Phase 2.
3. Confirm all three CI jobs are green on PR 2 against `main`, then review and approve it.
4. Merge PR 2. Tag the result `beta-readiness-2026-11`.

5. Then retarget **PR 3** to `main` (rebase onto it if PR 2 was squashed), confirm CI, review, merge,
   and tag `closed-beta-readiness-2026-11`.

## Before merging PR 3

- Database: migrations `0007_closed_beta.sql` and `0008_integrations.sql` are additive (new tables,
  columns, RLS policies, revokes, delete-protection triggers). Take a backup first. `0007` adds
  triggers that block deletes on financial and audit tables; maintenance scripts that delete such
  rows must set `tropos.allow_record_deletion=on` deliberately.
- Configuration: staging/production now **require** `AUTH_MODE=oidc`, `SESSION_SECRET`,
  `RATE_LIMIT_STORE=postgres`, `DATABASE_URL`; production also requires a strong
  `PAYMENT_WEBHOOK_SECRET`, `SIMULATION=off`, `AUTO_SEED=off`. Set `TRUSTED_PROXY_HOPS` behind a proxy.
- Bootstrap the first admin with `npm run db:bootstrap-admin -w @tropos/core-api -- <email>`.

## Before merging PR 2

- Database: migration `0006_beta_readiness.sql` is additive (new tables and columns, RLS policies and
  revokes). Take a backup before applying it to any shared database.
- Operations: the original prototype moved from `/` to `/prototype/`. Bookmarks to
  `/operations.dc.html` must change to `/prototype/operations.dc.html`.
- Energy: the Phase 1 generic UI was replaced by the design port. There are no data migrations.
