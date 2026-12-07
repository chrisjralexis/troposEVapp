# Cross-product reporting: architecture, data contract and disclosure methodology

**Status:** a tested slice, built in C.5.5 and corrected in C.6.0. It is **disabled by default** (`CROSS_PRODUCT_REPORTING=off`), and production refuses `on` at startup.

Turning it on outside demo or test needs REAP's explicit approval and an authorised integration plan (docs/06-integrations.md). Nothing is ever published. No commercial-to-government reporting is enabled.

**This is not formal statistical disclosure certification.** The rules below are conservative engineering safeguards with demonstration-default thresholds. They are not an approved statistical disclosure policy (decision DEC-C5-01).

**What it does.**
- A commercial organisation on Tropos can opt in, one indicator at a time, to let a jurisdiction's institutions receive **aggregates** of its data.
- A contributor at one of the jurisdiction's agencies prepares an aggregate for a calendar year and hands it to the jurisdiction's own review.
- A reviewer and a different approver accept it as an input to the institution's own work, or return it.

**What it does not do.**
- It never publishes anything.
- It never creates Transition datasets or observations, and never feeds national indicators.
- It never scales figures up or presents them as national.
- It never shows the institution an organisation, site, session, driver, vehicle, customer, payment or raw row.

## 1. Flow

| Who | Action | API call | Effect |
|---|---|---|---|
| Organisation administrator (`org_admin`) | Grant consent, per indicator, own jurisdiction only, optional expiry | `POST /v1/ecosystem/consents` | Creates a consent |
| Organisation administrator | Revoke consent | `POST /v1/ecosystem/consents/revoke` | Withdraws contributions under review |
| Organisation administrator | Check where its data was used | `GET /v1/ecosystem/consents` | Lists the contributions that used it |
| Contributor | Preview a year | `POST …/contributions/preview` (`period` YYYY) | The figures shown are recorded in the ledger |
| Contributor | Submit | `POST …/contributions` | State becomes submitted |
| Reviewer | Review | `POST /contributions/{id}/decision` with `review` | State becomes reviewed |
| Publisher (not the reviewer, not the preparer) | Accept | `… accept` | State becomes accepted |
| Reviewer or publisher | Return, with a reason | `… return` | State becomes returned |

Requests are checked in this order:

1. The feature is disabled: 503 `capability_disabled`.
2. Not signed in: 401.
3. Not the organisation's administrator: 403. Platform administrators and charge operators can never give consent for an organisation.
4. Not a member of the jurisdiction: 404.
5. The wrong role: 403. Only contributors prepare. Viewers cannot see contributions.

## 2. Authority, consistency and separation of duties

| Action | Who | Enforced by |
|---|---|---|
| Grant or revoke consent | `org_admin` of that organisation, for its own jurisdiction (`tenants.territory`) | API (403 or 422). Roles are read on every request, so a removed administrator is refused straight away |
| Concurrent grants | One consent and one audit record | Unique partial index; the losing request retries and returns the existing consent |
| Expiry | An expired consent counts exactly like a revoked one; a new grant replaces it | API (`expires_at`) |
| Prepare or submit | Contributor of the jurisdiction, for their own agency | API, after an RLS read of the caller's own membership |
| Submission racing a revocation | Never leaves an open contribution relying on a revoked consent | The submission locks active consents `FOR SHARE` and revocation takes `FOR UPDATE`, so one of two outcomes follows: the revocation withdraws what was stored, or the submission no longer sees the consent. Tested on PostgreSQL |
| Concurrent releases of one year | Serialised | Advisory transaction lock on (jurisdiction, indicator, year) |
| Concurrent decisions | Exactly one succeeds | Conditional `UPDATE … WHERE state = …`. Tested on PostgreSQL |
| Concurrent submissions for one year | One contribution; the others get 409 | Check under the grid lock, plus a unique partial index |
| Review, then accept | Different people, neither the preparer | API, plus CHECK constraints in the database |
| Content after submission; accepted, returned or withdrawn contributions; the release ledger | Never change | Triggers |

## 3. Data contract (preview response and stored `payload`)

| Field | Meaning |
|---|---|
| `indicator` | From `CONTRIBUTION_INDICATORS` (`packages/shared/src/domain/contributions.ts`): definition, unit, scope, and `notFor` (uses that are not valid) |
| `period` | Always a calendar year (`YYYY`) in the jurisdiction's time zone. A monthly request is refused with 400 |
| `status` | `published`, `partly_suppressed`, `suppressed`, `no_data`, `no_consent` or `withheld_revision`. Only the first two can be submitted |
| `total` | `{ value, records, status, organisations }`. The value is null when not released. It is never 0 for missing data |
| `cells[]` | 12 months `{ period, value, records, status }` |
| `reasons[]` | Why figures are withheld, in plain language |
| `coverage.consentingOrganisationsWithData` | Given only for a released total. **How many other organisations hold data, or whether any exist, is not disclosed** |
| `quality` | `excludedRecords` is given only for a released total, and only when it is 0 or at least 5. `excludedRecordsBand` gives `0`, `1–4` or `5+` |
| `suppression` | The thresholds in force, `secondary` and `sticky`, the number of suppressed cells, and `policyStatus` ("demonstration defaults") |
| `synthetic`, `provenance` | Demonstration flag; source product, method version `tropos.contrib.v2`, generation time, data basis |

**Indicators**

| Id | Unit | Record (for thresholds) | Population |
|---|---|---|---|
| `ops.charging_sessions` | sessions | session | Completed sessions that ended in the year at **public** sites (`sites.access = 'public'`) whose **site operator** consented. Restricted sites (fleet depots, workplaces) are excluded |
| `ops.charging_energy_mwh` | MWh | session | Metered energy of the same sessions |
| `energy.monitored_generation_mwh` | MWh | **site, counted once per year** | Generation intervals of consenting clients' sites. A site is synthetic for the year if any of its intervals is simulated |

There is no private-charging indicator. One would need an explicit, separately labelled indicator and approval.

## 4. Disclosure-control methodology (C.6.0)

The rules are implemented as a pure function, `services/core-api/src/services/disclosure.ts`, unit-tested in `test/disclosure.test.ts`.

**Unit of release: a fixed grid.** One indicator, one jurisdiction, one calendar year, broken down by month. Months are released only as cells of their year. Overlapping or ad-hoc periods are not offered.

**Release ledger.** Every figure shown for a grid is appended to `ecosystem_release_ledger`, whether in a preview or a submission. Each new release is checked against all earlier releases of the same grid. A preview counts because its reader has seen the figures. The ledger is append-only, and the organisation sets it holds never leave the module.

**Rules, in order.** When safety cannot be established, the release fails closed.

1. **Distinct contributors** (defect A). Records are counted over the whole cell. A site that reports in eight months is one contributor to the year; each session counts once.
2. **Primary suppression.** A month, or the year, is small if it has:
   - fewer than **5 records**;
   - fewer than **3 organisations**; or
   - one organisation above **75 %** of the value (dominance).

   These are demonstration defaults. With two organisations, each could subtract its own figure and learn the other's, which is why the minimum is three.
3. **A small year** releases nothing.
4. **Sticky suppression.** A month hidden in any earlier release of the grid stays hidden. A later release therefore cannot reveal it next to an earlier total.
5. **Revisions** (late data, consent changes). Comparing two releases must not isolate a small group, so:
   - If the set of organisations differs from an earlier release by 1 or 2 organisations, in either direction, **everything is withheld** (`withheld_revision`).
   - If the year's total changed by fewer than 5 records, everything is withheld.
   - A month whose value changed by fewer than 5 records is hidden.
6. **Complementary suppression**, repeated until stable (defect C). The hidden months together are recoverable as the total minus the visible months, so together they must not be small. If they are, the smallest visible month is hidden too.

**What this addresses:**
- Recovering a hidden month from the annual total and the visible months (rule 6).
- Recovering it from a separately requested month (fixed granularity).
- Recovering it from an earlier release's total (rules 4–5).
- Recovering one organisation's figure from consent changes (rule 5).
- Dominance (rule 2).
- Single-contributor disclosure (rule 2).

**Known limits** (decisions needed before any real use):
- **Thresholds.** 5 records, 3 organisations and 75 % dominance are demonstration defaults, not approved by any statistics office.
- **Strict revision rule.** Once a year has been released, a single organisation joining or leaving withholds that year until at least three organisations change together. In practice, revisions need an institutional policy, for example releasing only closed years once, or scheduled revisions.
- **Linked tables.** Different indicators over the same records (sessions and MWh) are controlled separately. Comparing them can reveal average energy per session, which is not considered sensitive here.
- **Prior knowledge.** Contributors know their own figures. An organisation with a large share learns more about the others than an outsider does. The dominance rule limits but does not remove this.
- **Value changes with unchanged records** (energy corrections) are caught only through rule 5's record difference, together with sticky suppression.
- **No noise or rounding** is applied. Values are exact when released.
- **Thresholds are global constants**, not per-jurisdiction settings.

## 5. Synthetic and real data

- **Demonstration jurisdictions** count only synthetic records. They are refused (409) where synthetic data is not reported.
- **Real jurisdictions** never count synthetic records.

## 6. Consent lifecycle

- **Grants.** One active consent per organisation, indicator and jurisdiction. An optional expiry date must be in the future. Concurrent grants are idempotent.
- **Revocation and expiry.** Both end the consent. Revocation keeps the row and withdraws the contributions under review that used it; accepted contributions keep their history.
- **Re-grant.** A new grant is a new row.
- **Transparency.** An organisation administrator sees which contributions used its data.

**Open decisions** (none assumed):
- legal basis and agreement;
- who may consent;
- default consent duration;
- the fate of accepted contributions after revocation;
- the revision policy.

## 7. Tests

| File | Coverage |
|---|---|
| `test/c6-reporting-defects.test.ts` | Defects A, B and C, checked against independent database counts. Includes 8 sessions at a restricted site, and checks charging energy (MWh) as well as session counts |
| `test/disclosure.test.ts` | Each rule on its own, including the reviewer's 420 / 354 / 62 / 4 numbers |
| `test/c5-cross-product.test.ts` (revised) | The end-to-end flow, authority, isolation, separation of duties, revocation, the application role denied, synthetic data, and revision through the API |
| `test/c6-consent-concurrency.test.ts` | Concurrent grants, expiry, membership changes. On PostgreSQL only: submission racing revocation (6 iterations), concurrent decisions, and concurrent submissions |

## 8. Not built

| Item | Notes |
|---|---|
| A statistics-office-approved disclosure policy and per-jurisdiction thresholds | Institutional decision |
| A revision and release-calendar policy | Institutional decision |
| Additional indicators | Definitions to be agreed per indicator |
| Any route from an accepted contribution to published national statistics | Not designed; needs explicit approval |
