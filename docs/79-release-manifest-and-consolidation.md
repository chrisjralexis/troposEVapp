# Release manifest and consolidation plan (C.8.1)

Status: **plan**. Nothing here has been merged, tagged or protected. Each step that changes `main`, tags, repository settings or visibility needs the owner's explicit approval (owner actions OA-01 to OA-08 in the [owner action register](qa/c8-owner-action-register.md)).

## 1. Branch and pull-request inventory

All Tropos work lives in **25 stacked draft pull requests**. Each targets the previous phase's branch, so `main` still holds only the pre-Tropos baseline.

| PR | Branch | Base | Phase |
|---|---|---|---|
| #1 | `feature/tropos-ecosystem-foundation` | `main` | Foundation |
| #2–#10 | `feature/tropos-ecosystem-beta-readiness` … `feature/tropos-phase5.5-ecosystem-acceptance` | previous | Phases 2–5.5 |
| #11–#18 | `feature/tropos-phase6-pilot-transition` … `feature/tropos-phase6.7-public-data` | previous | Phases 6–6.7 |
| #19–#24 | `feature/tropos-c2.2-core-remediation` … `feature/tropos-c7-pilot-assurance` | previous | C.2.2–C.7 |
| #25 | `feature/tropos-c8-release-staging` | #24 | C.8 (this phase) |

At the end of C.8 the head branch is **224+ commits ahead of `main`**. Every phase branch is an ancestor of the next one; nothing was rebased or force-pushed.

## 2. Release-candidate manifest (RC `1.0.0-rc.1`, proposed)

| Component | Version source | Value at C.8 |
|---|---|---|
| Source | git commit | the final C.8 SHA (see the [C.8 report](qa/phase-c8-report.md)) |
| Core API | `services/core-api/package.json` | 0.4.0 (to be bumped to 1.0.0-rc.1 at tagging) |
| Database schema | `database/migrations` | 0001–0052, append-only; checksums recorded by the migration runner |
| Container image | `deploy/Dockerfile`, built by CI with `GIT_SHA` | `tropos:<12-char SHA>` (`/readyz` reports the build) |
| Web apps | Operations, Energy, Transition (inside the same image) | same SHA |
| Driver | Expo app (`apps/driver`) | built separately with EAS; not part of the server release |
| OpenAPI | `docs/api/openapi.yaml` | 270 operations; contract test enforces coverage |

### Migration checksum continuity

- Migrations are append-only. Applied files are never edited; the runner stores each file's checksum and refuses to start if an applied file has changed.
- C.8 adds 0051 (outbox delivery lease) and 0052 (AI gateway). Both are additive: new columns, new constraints, new tables.
- 0051 replaces the outbox state and secret checks with wider ones. A row valid before is still valid after.
- **Upgrade rehearsal (C.7 → C.8):** apply 0001–0050, seed, then apply 0051–0052 on the same database. The core suite does this on every run (PGlite and PostgreSQL). It is also listed as a staging acceptance test in [80 §10](80-dokploy-staging-package.md#10-staging-acceptance-tests).

## 3. Consolidation and merge strategy (recommended)

1. **Freeze.** No new phase branch is stacked on #25 until consolidation is decided.
2. **Single release branch.** Create `release/1.0` from the C.8 head (the head contains every phase).
3. **One reviewed merge into `main`.** Merge `release/1.0` into `main` with a merge commit, not a squash. This keeps each phase's history and its commit trailers.
4. **Close the stacked PRs as superseded.** Only after the merge, and only with owner approval. Each closing comment points to the merge commit; the branches are kept, not deleted.
5. **Tag** `v1.0.0-rc.1` on the merge commit (signed annotated tag), then `v1.0.0` after staging acceptance.

Alternative (not recommended): merging each PR in sequence. It means 25 merges and repeated CI runs, and produces the same final tree.

## 4. Versioning and immutable tags

- **Semantic versioning** for the platform: MAJOR for breaking API or schema changes that need coordinated client updates, MINOR for additive features, PATCH for fixes.
- The API path version (`/v1`) changes only on a breaking API change.
- **Tags are immutable.** Protect `v*` tags with a tag ruleset: no deletion, no force-update.
- **Images** are tagged with the git SHA (immutable) and the release tag. Deployments always reference the SHA tag or the image digest, never `latest`.

## 5. Required checks and branch protection (proposed settings)

The integration could not read the current protection (HTTP 403). The owner applies these settings:

| Setting | Value |
|---|---|
| Protected branches | `main`, `release/*` |
| Required status checks | `checks`, `api-postgres`, `container`, `docker-transition`, `cross-browser` (the CI jobs in `.github/workflows/ci.yml`) |
| Reviews | 1 approving review; dismiss stale approvals |
| History | Linear history off (merge commits allowed); force-push and deletion blocked |
| Signed commits | Recommended for release tags |
| Deployments | GitHub Environments `staging` and `production`, each with required reviewers; production never deploys automatically |

## 6. Rollback

| Layer | Method |
|---|---|
| Code and image | Redeploy the previous image SHA ([80 §8](80-dokploy-staging-package.md#8-backup-restore-and-rollback)). |
| Database | Migrations are forward-only. The default is roll-forward with a fix migration. If a migration damaged data, restore the pre-deploy backup taken by the deploy procedure. |
| Feature switches | AI (`AI_PROVIDER`, the emergency switch), cross-product reporting, Transition and connectors can each be turned off without a deploy. |

0051 and 0052 are backward-compatible for the previous image: the old code ignores the new columns and tables. A C.8 → C.7 image rollback works without a database restore. One exception: a C.7 worker would not recover messages left in the new `sending` or `unknown` states. An administrator reviews those in the console.

## 7. Licensing and IP review

| Item | Finding | Action |
|---|---|---|
| Repository licence | **None** (no `LICENSE` file; GitHub reports no licence). Default copyright applies, but a public repository without a licence invites confusion. | OA-04: the owner chooses a proprietary notice or a licence |
| Third-party dependencies | SBOM and licence inventory exist (`docs/sbom/`); public-data sources have licence guards (C.4.4, 6.7.3) | Re-run the SBOM at tagging |
| Brand and names | "Tropos" and product names are not registered trade marks as far as the repository shows | OA-05: trade-mark search and registration decision |
| Contributions | Commits are by the owner and AI-assisted sessions (trailers record this) | Contributor agreement before any external contributor |
| Confidential material | The business case and real data are excluded by policy; the secret scanner runs in `npm run check` | Keep |

## 8. Public repository: implications and governance

The repository is **public**. Consequences:

- **Code, architecture and security design are visible.** This includes the disclosure rules, the RLS design and the outbox fencing. That is acceptable for defensive designs, but it lowers the cost of targeted attacks.
- **Issues and PR text are public**, as is everything in commit history. History is never rewritten, so anything committed in the past stays visible.
- **Forks are possible.** Without a licence, nobody may legally reuse the code, but the code can still be copied.

Recommendations (owner decision OA-03; **visibility is not changed by this phase**):

1. **Make the repository private** before commercial pilots. Alternatively, keep a public mirror of selected packages only.
2. Enable secret scanning, push protection and Dependabot alerts, plus private vulnerability reporting (`SECURITY.md`).
3. Keep pilot configuration, customer names and commercial terms outside the repository (a private operations repository or the secret store).
4. Add CODEOWNERS for `database/migrations`, `services/core-api/src/services/disclosure.ts`, `deploy/` and `docs/security/`.
