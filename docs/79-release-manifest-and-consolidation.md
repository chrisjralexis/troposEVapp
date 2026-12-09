# Release manifest and consolidation plan (C.8.1, updated C.9.0.12)

Status: **plan**. Nothing here has been merged, tagged or protected. Each step that changes `main`, tags, repository settings or visibility needs the owner's explicit approval (owner actions OA-01 to OA-08 in the [owner action register](qa/owner-action-register.md)).

## 1. Branch and pull-request inventory

All Tropos work lives in **25 stacked draft pull requests**. Each targets the previous phase's branch, so `main` still holds only the pre-Tropos baseline.

| PR | Branch | Base | Phase |
|---|---|---|---|
| #1 | `feature/tropos-ecosystem-foundation` | `main` | Foundation |
| #2–#10 | `feature/tropos-ecosystem-beta-readiness` … `feature/tropos-phase5.5-ecosystem-acceptance` | previous | Phases 2–5.5 |
| #11–#18 | `feature/tropos-phase6-pilot-transition` … `feature/tropos-phase6.7-public-data` | previous | Phases 6–6.7 |
| #19–#24 | `feature/tropos-c2.2-core-remediation` … `feature/tropos-c7-pilot-assurance` | previous | C.2.2–C.7 |
| #25 | `feature/tropos-c8-release-staging` | #24 | C.8 |
| #26 | `release/1.0` | **`main`** | C.9.0: the consolidation PR (draft) |

**C.9.0 step 2 is done:** `release/1.0` was created from the C.8 head (`71a0f07`) and carries the C.9.0 commits. Draft PR #26 targets `main`, so it shows the whole ecosystem as one reviewable diff (over 230 commits). It is **not merged**: merging needs the owner's approval (OA-01). Every phase branch is an ancestor of the next one; nothing was rebased or force-pushed.

## 2. Release-candidate manifest (RC `1.0.0-rc.1`)

| Component | Version source | Value at C.8 |
|---|---|---|
| Source | git commit | head of `release/1.0` (the final SHA is in the [C.9.0 report](qa/phase-c9-report.md)) |
| Platform and Core API | root and `services/core-api/package.json`; `/v1/meta` `version` | **1.0.0-rc.1** (set in C.9.0; the git tag `v1.0.0-rc.1` waits for OA-07) |
| Database schema | `database/migrations` | 0001–0052, append-only (C.9.0 added none); checksums recorded by the migration runner. Generated reference: `docs/handbook/reference/schema.md` |
| Container image | `deploy/Dockerfile`, built by CI with `GIT_SHA` | `tropos:<12-char SHA>` (`/readyz` reports the build) |
| Web apps | Operations, Energy, Transition (inside the same image) | same SHA |
| Driver | Expo app (`apps/driver`) | built separately with EAS; not part of the server release |
| OpenAPI | `docs/api/openapi.yaml` | 272 operations (C.9.0 added the AI budget removal and usage resolution); contract test enforces coverage; generated reference `docs/handbook/reference/api.md` |
| Commit manifest | `git log --oneline origin/main..release/1.0` | every phase commit; the PR #26 commit list is the readable form |
| SBOM | `npm sbom --omit dev --sbom-format cyclonedx` (run in CI) | CycloneDX 1.5, 535 production components at C.9.0 |
| Licences | `docs/sbom/licences.md`, checked in CI (`license-inventory.mjs --check`) | 0 flagged for review |
| Corporate website | `apps/website` (static, separate from the image) | not published; `noindex` by default |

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
| Required status checks | all six CI jobs: `checks`, `api-postgres`, `container`, `docker-transition`, `e2e`, `cross-browser` (`.github/workflows/ci.yml`) |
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

0051 and 0052 are backward-compatible for the previous image: the old code ignores the new columns and tables. **C.9.1 rehearsal (RB-01):** this was confirmed by running the C.8 image against the 0052 schema, but its `/readyz` reported 503 (exact schema match), so a health-routed proxy would keep it out of service. Images from C.9.1 onwards report `ready` with `schemaAhead: true`; for an older image, use the backup-restore path ([42](42-deployment.md)). A C.8 → C.7 image rollback works without a database restore. One exception: a C.7 worker would not recover messages left in the new `sending` or `unknown` states. An administrator reviews those in the console.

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
4. Add CODEOWNERS (OA-25). Proposed file, to be created only when the owner names the reviewers:

```
# .github/CODEOWNERS (proposal; replace @owner-team with named reviewers)
/database/migrations/                         @owner-team
/deploy/                                      @owner-team
/.github/workflows/                           @owner-team
/services/core-api/src/services/disclosure.ts @owner-team
/services/core-api/src/services/intelligence.ts @owner-team
/services/core-api/src/services/ai-*.ts       @owner-team
/services/core-api/src/http/                  @owner-team
/docs/security/                               @owner-team
```

## 9. Immutable image publication (C.9.0.12, inactive)

`deploy/publish-image-workflow.example.yml` is a complete GitHub Actions workflow kept **outside** `.github/workflows/`, so it cannot run. Nothing has been published to GHCR. The owner activates it (OA-24) by:
- pinning the two actions marked `<PIN>` to reviewed commit SHAs;
- creating the `release` environment with required reviewers;
- moving the file into `.github/workflows/`.

| Property | How the workflow provides it |
|---|---|
| Trigger | Manual dispatch only, with an existing annotated release tag (`v1.0.0-rc.1` …) whose commit is on `main` or `release/1.0`; runs in the `release` environment (required reviewers = manual approval) |
| Immutable tags | `ghcr.io/<owner>/tropos:<full SHA>` plus the release tag; the digest is recorded in the run summary; never `latest` |
| Vulnerability scan | Trivy on the built image before push. **C.9.1:** every HIGH or CRITICAL finding blocks the push, fixable or not, unless REAP has approved a time-limited exception in `deploy/trivyignore.yaml` (§10) |
| SBOM | `npm sbom` CycloneDX attached as an artifact |
| Provenance | `actions/attest-build-provenance` on the pushed digest |
| Rollback | Redeploy the previous digest recorded in the earlier run (no rebuild) |
| Least privilege | `contents: read`, `packages: write`, `id-token: write`, `attestations: write` only in that job |

## 10. C.9.1 release assurance and the exact merge and release sequence

### What changed in the (still inactive) workflow
* **Pinned:**
  * every action by commit SHA (checkout v7.0.1, upload-artifact v7.0.2, attest-build-provenance v4.2.2);
  * the scanner by image digest (Trivy 0.76.2).
* **The verify job runs before anything is built.** It checks that:
  * the tag matches `v<semver>`, is **annotated**, and its commit is on `main` or `release/1.0`;
  * if REAP adopts signed tags, the signature is valid;
  * the six required CI jobs (§5) **completed successfully for that exact commit** (`scripts/release-checks.mjs`, unit tested).
* **The publish job:**
  * runs in the `release` environment, which needs reviewers;
  * defaults to `dry_run=true`;
  * never overwrites an existing tag;
  * runs `scripts/release-dry-run.sh`, which:
    * builds the image;
    * asserts the build SHA, the OS-patch marker and the non-root user;
    * runs Trivy (**all** HIGH and CRITICAL findings block, with exceptions only via approved `deploy/trivyignore.yaml`);
    * produces the **image SBOM** (CycloneDX from the image: the source of truth for shipped software) and the lockfile SBOM;
    * writes `release-out/release-record.json`;
  * then pushes, records the digest, attests provenance and uploads the evidence.
* **Staging runs only a digest:** `TROPOS_IMAGE` must be `…@sha256:…`, enforced by `scripts/check-deploy.mjs`. The local-build path is the separate `compose.staging.local.yml` override, and a rehearsal can never pass as staging.

### Dry-run evidence (independent, nothing published)
* **Local dry run** (clean worktree of `94223bd`): the build and SBOMs succeeded, and the scan **blocked** with 25 HIGH/CRITICAL findings. The sandbox cannot reach Debian security, so OS patches could not be applied. The dry run now **refuses** an image whose `/etc/tropos-os-patch` is not `applied`.
* **CI** (run 48291625224, `6b6d5d2`, OS patches applied): **9** HIGH/CRITICAL findings remain, all Debian OS packages with no fixed version, and **0** in application dependencies. A real dry run will therefore **block** until REAP decides OA-32 ([proposal](security/c9.1-vulnerability-exception-proposal.md)). That is the intended behaviour: nothing is waived silently.

### Exact sequence (each step needs REAP's explicit approval; none has been taken)
1. REAP reviews PR #26 at a named commit, and CI is green on that commit for all six jobs.
2. **OA-32:** decide on the vulnerability exceptions or the base-image change. If exceptions are approved, they are committed to `deploy/trivyignore.yaml` and CI is re-run.
3. **OA-01:** merge PR #26 into `main` at that commit, using a merge commit (not a squash) so the history is kept.
4. **OA-06 and OA-25:** apply branch protection and CODEOWNERS to `main`.
5. **OA-07:** create the **annotated** tag `v1.0.0-rc.1` on the merge commit (signed, if adopted).
6. **OA-24:** move the workflow into `.github/workflows/`, create the `release` environment with reviewers, and run it with `dry_run=true` on the tag. Review the scan, the SBOM and the record.
7. Run it again with `dry_run=false`. The digest is recorded and the GHCR package stays **private**.
8. **OA-02:** close the superseded PRs #1–#25. Their branches are kept.
9. Staging (Gate C) deploys only that digest ([93](93-infrastructure-schedule-and-budget.md) §6).

