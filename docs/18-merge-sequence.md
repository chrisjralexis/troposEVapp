# 18 · Branches and merge sequence

No branch is merged without REAP's explicit approval. `main` is never pushed to directly.

| Order | Branch | PR | Contents | Base |
|---|---|---|---|---|
| 1 | `feature/tropos-ecosystem-foundation` | #1 (draft) | Phase 1: monorepo, Core API, shared model, Energy foundation, Driver live mode, Ops live console, CI | `main` |
| 2 | `feature/tropos-ecosystem-beta-readiness` | draft, opened after this document | Phase 2: Operations React port wired to Core, Energy design and asset management, Driver journeys and state hooks, Core beta-readiness API, interop scenarios A–E, security pack, staging templates | `feature/tropos-ecosystem-foundation` |

The Phase 2 branch is stacked on the Phase 1 branch, so PR 2 shows only Phase 2 changes.

## Recommended sequence

1. Review and approve **PR #1**, then merge it into `main` (squash or merge commit, as REAP prefers).
2. Retarget **PR 2** from `feature/tropos-ecosystem-foundation` to `main`. If #1 was squashed, rebase
   the Phase 2 branch onto the new `main` first. A force-with-lease push is acceptable then, because
   the branch only contains already-reviewed history plus Phase 2.
3. Confirm all three CI jobs are green on PR 2 against `main`, then review and approve it.
4. Merge PR 2. Tag the result `beta-readiness-2026-11`.

## Before merging PR 2

- Database: migration `0006_beta_readiness.sql` is additive (new tables and columns, RLS policies and
  revokes). Take a backup before applying it to any shared database.
- Operations: the original prototype moved from `/` to `/prototype/`. Bookmarks to
  `/operations.dc.html` must change to `/prototype/operations.dc.html`.
- Energy: the Phase 1 generic UI was replaced by the design port. There are no data migrations.
