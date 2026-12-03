# 66 · Release candidate RC-1 and review checklist (Phase 6 WS1, 3 Dec 2026)

**RC-1 = `15e89c5`**, the head of `feature/tropos-phase5.5-ecosystem-acceptance` (draft PR #10). It is the independently reviewable baseline. Phase 6 work continues on `feature/tropos-phase6-pilot-transition`, which starts from RC-1 and adds to it. Nothing has been merged or retargeted, and `main` is untouched.

## 1 · Verified facts (3 Dec 2026)

| Check | Result |
|---|---|
| Ancestry | `main` (`e4e9e09`) ⊂ #1 ⊂ #2 ⊂ … ⊂ #10 (`15e89c5`): one linear stack, verified with `git merge-base --is-ancestor` |
| Pull requests | #1–#10 open, draft, not merged |
| CI on `15e89c5` | All four jobs green: checks; API on PostgreSQL 16 (with backup drill, production-profile and staging smoke); Docker image and container smoke; browser e2e |
| Local baseline on the Phase 6 branch | Core **366/366** on PostgreSQL 16 with RLS |
| Migrations | 0001–0025, forward-only, each recorded with a checksum in `schema_migrations` (an edited applied migration is refused at start-up) |
| Dependencies | `npm audit`: 0 critical, 0 high, 3 moderate (see §4) |

## 2 · Release strategy (recommended; needs REAP approval)

1. **Senior engineer review of RC-1** using `docs/62-developer-handover.md` and this checklist (§5).
2. Retarget #10 to `main` and merge with a **merge commit**. One linear stack means one merge brings in all ten phases with their history (docs/18 option A). Do not squash: later branches, including Phase 6, would then need rebasing.
3. Tag `v0.5.5-rc1` (or the name REAP prefers) on the merge commit. Build the image `tropos:<sha>` from the tag.
4. Rebase nothing. The Phase 6 branch already contains RC-1 and can be retargeted to `main` after that merge.

## 3 · Database upgrade and recovery

**Before migrating any existing database:**

```
scripts/db-backup.sh                                      # record the backup id with the release
npm run db:preflight -- postgres://…                      # read-only; exit 1 = stop
```

`scripts/upgrade-preflight.mjs` checks the constraints that migration 0021 adds:
- one active session per driver;
- one payment per session;
- one charge debit per session;
- one top-up credit per payment.

It skips a check once the migration is applied, because the constraint then guarantees it.

**Verified on 3 Dec 2026:** a Phase 5.4 database with data, given one driver with two active sessions:
- the preflight reported `FAIL … usr_drv_01×2` and exited 1;
- the migration then failed on `sessions_active_user_uq` and **rolled back completely**: still 20 migrations, no partial columns;
- after the duplicate was resolved, the preflight passed;
- the migration applied 0021–0025;
- the preflight then reported the check as enforced.

**Rollback compatibility of 0021–0025 with Phase 5.4 code (previous image on the new schema):**

| Migration | Effect on older code |
|---|---|
| 0021 | New `state` column defaults to `completed`. `response`/`status_code` become nullable. Older code still writes complete rows. The new unique indexes only reject what older code should not do |
| 0022 | Narrower vehicle RLS. Older API code already filtered personal vehicles |
| 0023 | Adds a read policy only |
| 0024 | New column with default `{}`. Older code ignores it |
| 0025 | New table. Older code ignores it |

**Rollback procedure:** docs/42 §Versions and rollback.
1. Redeploy the previous image.
2. Restore the pre-deploy backup only if the data itself must be reverted (`db-restore.sh` → `db-verify.sh`, into a new database, then switch `DATABASE_URL`).

Never hand-edit a production schema or an applied migration.

## 4 · Dependency review

| Advisory | Package path | Reachable? | Decision |
|---|---|---|---|
| GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4 (moderate, minimatch < 11.0.8) | `expo@57` → `@expo/fingerprint@0.20.17` → `minimatch@10.2.6` | Build-time only: fingerprinting the project's own files with the project's own glob patterns. Never runs in the API or web servers or in the app at run time | **Accepted, monitored.** npm's suggested fix downgrades Expo 57 to 52 (a breaking major change). A forced override to minimatch 11 would violate `@expo/fingerprint`'s declared `^10.2.6`. Revisit with the next Expo 57 patch release |

CI fails on any high or critical advisory (`npm audit --omit=dev --audit-level=high`). That gate is unchanged.

## 5 · Review checklist for the independent reviewer

**Security and data**
- [ ] RLS:
  - every tenant table has a policy;
  - the application connects as a non-superuser (`docs/57` §1; `isolation-matrix`, `security-audit`).
- [ ] Every `db.sys(` (RLS bypass) is justified (`docs/security/privileged-paths.json` and its test).
- [ ] Money:
  - idempotency is claim-first;
  - uniqueness backstops exist;
  - receipts say "sandbox" (`concurrency`, `financial-integrity`).
- [ ] Charging:
  - nothing retries an ambiguous remote start or stop;
  - CSMS has an advisory lock per charger (`csms-multi-instance`).
- [ ] Production guards: start-up refuses simulation, seeding, unverified connectors, a missing upload scanner and a weak session secret (`config.test`, `profile-smoke.mjs`).
- [ ] Secrets: none in the repository (`npm run check:secrets`); fixture emails use `example.invalid`.

**Operability**
- [ ] `docker build` and the container smoke (CI) pass.
- [ ] `backup-drill.mjs` passes on the target provider (not yet: needs REAP's account).
- [ ] The preflight and migration run on a copy of the target database.
- [ ] Health checks:
  - `/healthz` is liveness;
  - `/readyz` covers the schema version and the database;
  - `/v1/meta` gives the build id.

**Honesty of data**
- [ ] Missing values are `null` and render as "—".
- [ ] Every reading carries its source.
- [ ] Synthetic data is labelled and excluded from official reports (Phase 6 WS3).

**Sign-off:** reviewer name, date, findings, decision. Recorded in the PR, not in this file.
