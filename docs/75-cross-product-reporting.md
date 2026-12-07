# Cross-product reporting: architecture and data contract (Phase C.5.5)

**Status:** a tested vertical slice, **disabled by default** (`CROSS_PRODUCT_REPORTING=off`). Production refuses `on` at startup. Turning it on anywhere other than demo or test needs REAP's explicit approval and an authorised integration plan (docs/06-integrations.md). Nothing in this slice publishes anything, and no commercial-to-government reporting is enabled.

**What it does.** Commercial organisations on Tropos (charge-point operators in Operations, clients in Energy) can opt in, one indicator at a time, to let a jurisdiction's institutions receive **aggregates** of their data. A contributor at one of the jurisdiction's agencies prepares an aggregate for a period and hands it to the jurisdiction's own review. A reviewer and a different approver then accept it as an input to the institution's own work, or return it.

**What it does not do.**
- It never publishes, and never creates Transition datasets or observations.
- It never feeds Transition indicators such as EV stock, generation shares or NDC progress.
- It never estimates national totals or EV penetration.
- It never shows the receiving institution an organisation, site, session, driver, vehicle, customer, payment or raw row.

## 1. Flow

```
Organisation administrator (org_admin)            Institution (Transition roles in the jurisdiction)
───────────────────────────────────────            ─────────────────────────────────────────────────
POST /v1/ecosystem/consents   ──► consent ───┐
   (per indicator, own jurisdiction only)     │     contributor: POST …/contributions/preview   (nothing stored)
POST /v1/ecosystem/consents/revoke            ├──►  contributor: POST …/contributions           → submitted
   (withdraws contributions under review)     │     reviewer:    POST /contributions/{id}/decision review → reviewed
GET  /v1/ecosystem/consents (transparency:    │     publisher:   … accept → accepted  (not the reviewer, not the preparer)
   which contributions used our data)  ◄──────┘     reviewer/publisher: … return (reason required) → returned
```

The route-level checks, in order, are:

1. **Disabled:** 503 `capability_disabled`.
2. **Unauthenticated:** 401.
3. **Not the organisation's administrator:** 403. Platform administrators and charge operators cannot consent for an organisation.
4. **Not a member of the jurisdiction:** 404.
5. **Wrong role:** 403. Only contributors prepare. Viewers cannot see contributions.

## 2. Authority and separation of duties

| Action | Who | Enforced by |
|---|---|---|
| Grant or revoke consent | `org_admin` of that organisation, for the jurisdiction the organisation operates in (`tenants.territory`) | API (403 or 422) |
| Prepare (preview) | Transition contributor of the jurisdiction | API (RLS read of own membership) |
| Submit | Contributor, on behalf of their own agency | API (403) |
| Review | Reviewer, not the preparer | API and `CHECK (reviewed_by <> submitted_by)` |
| Accept | Publisher, neither the preparer nor the reviewer | API and `CHECK` constraints |
| Return | Reviewer or publisher, with a reason | API |
| Change content after submission | Nobody; a new version is prepared instead | Trigger `ecosystem_contribution_guard` |
| Change an accepted, returned or withdrawn contribution | Nobody | Trigger |

## 3. Data contract (`payload` of a contribution; also the preview response)

| Field | Meaning |
|---|---|
| `indicator.id`, `name`, `definition`, `unit`, `scope`, `notFor`, `record` | From the shared registry `CONTRIBUTION_INDICATORS` (`packages/shared/src/domain/contributions.ts`). `notFor` states the uses that are not valid (for example, EV penetration) |
| `jurisdiction`, `period` (`YYYY` or `YYYY-MM`), `timezone` | The period is computed in the jurisdiction's local time zone |
| `status` | `published`, `partly_suppressed`, `suppressed`, `no_data` or `no_consent`. Only the first two can be submitted |
| `total` | `{ value, records, status }`. The value is `null` when suppressed or when there is no data; it is **never 0 for missing data** |
| `cells[]` | One per month (12 for a year): `{ period, value, records, status }` |
| `coverage` | `level` is `all_tropos_organisations`, `partial` or `none`. It reports `consentingOrganisationsWithData` and `troposOrganisationsWithData`, and a note that coverage is relative to Tropos only and that nothing is scaled up |
| `quality.excludedRecords` | Sessions without both meter readings, or missing and suspect intervals. They are excluded and counted, never estimated |
| `suppression` | `minRecords` 5, `minOrganisations` 2, `secondary: true`, and the number of suppressed cells |
| `synthetic` | `true` only for demonstration jurisdictions |
| `provenance` | Source product, method version `tropos.contrib.v1`, generation time, and the data basis statement |
| Audit | Each consent grant or revocation, preview, submission and decision is an `audit_events` row (`ecosystem.*`). The contribution has its own event history (`ecosystem_contribution_events`) |

**Indicators in this slice**

| Id | Product | Unit | Record | Notes |
|---|---|---|---|---|
| `ops.charging_sessions` | Operations | sessions | charging session | Completed sessions that ended in the period, at sites in the jurisdiction whose **site operator** consented. The driver's organisation is not used: fleet sessions belong to the site operator |
| `ops.charging_energy_mwh` | Operations | MWh | charging session | Metered energy (stop register minus start register) of the same sessions |
| `energy.monitored_generation_mwh` | Energy | MWh | monitored site | Generation intervals of consenting clients' sites. A site is synthetic for the period if any of its intervals is simulated, and a mixed site is never counted as real |

## 4. Disclosure control

- **Primary suppression.** A cell is withheld when it has fewer than **5 records** (sessions, or sites for generation) or fewer than **2 organisations**. With one organisation, the figure would disclose that organisation's own commercial data.
- **Secondary suppression.** If exactly one month is withheld while the period total is published, the next smallest month is withheld too, so the hidden value cannot be recovered by subtraction. This reuses `suppressGroups` in `services/aggregate.ts`, the same rule as `/v1/reports/national`, now with a predicate for the organisation threshold.
- **Total suppression.** If the total itself is small, every cell is withheld and the contribution cannot be submitted.
- **No identifiers.** The SQL groups by month and organisation inside the module. Only counts and sums leave it. The tests check the stored payload for organisation ids and names, user ids, site ids, and session, vehicle and payment prefixes.
- **Who can read the tables.** The tables have **no grant** to the application role. Neither a commercial user's nor an institutional user's row-level-security session can read them (tested on PostgreSQL). The single module that uses them is listed in `docs/security/privileged-paths.json`.

**Known limits of the disclosure control.**
- There is no dominance rule, for example "no organisation above 80% of a cell". With two organisations, each can subtract its own figure from a published cell and learn the other's. Before any real use, decide whether to raise `minOrganisations` to 3 or add a dominance rule.
- Differencing across successive versions, or across overlapping periods with different consent sets, is not controlled.
- The thresholds are constants in the shared package, not per-jurisdiction settings.

## 5. Synthetic and real data

- **Demonstration jurisdictions** count only synthetic records. They are refused (409) where synthetic data is not reported (`REPORTS_INCLUDE_SYNTHETIC=off`).
- **Real jurisdictions** never count synthetic records.
- The payload carries the `synthetic` flag, and the provenance states the basis.

## 6. Consent lifecycle

- A consent is per organisation, indicator and jurisdiction. Repeating a grant is idempotent.
- Revoking a consent keeps the row (`revoked_at`, `revoked_by`).
- Revocation **withdraws** every contribution under review (submitted or reviewed) that relied on it. Accepted contributions keep their history.
- A later grant is a new row.
- The organisation administrator can list the contributions that used its data, with no access to the institution's review.

**Open questions for REAP and the institutions** (no answers are assumed):
- the legal basis and agreement for sharing;
- whether consent should expire;
- what happens to an accepted contribution after revocation (today it is kept as history);
- who in a customer organisation may consent (today: its administrator).

## 7. Tests

`services/core-api/test/c5-cross-product.test.ts` has 14 tests, which pass on PGlite and on PostgreSQL with RLS. They cover:
- disabled by default, and refused in production;
- no consent;
- consent authority (operator, platform administrator, another organisation, wrong or unknown jurisdiction, unknown indicator, idempotent repeat, audit);
- the one-organisation threshold;
- the affirmative aggregate, checked against an independent count;
- partial and full coverage;
- annual "no data" months;
- isolation (viewers, commercial users, platform administrators, other jurisdictions, wrong agency);
- submission, review and acceptance by three people, duplicates, return with a reason, history, audit, and no Transition dataset created;
- transparency for the organisation;
- separation of duties in the API and the database, for a person holding both roles;
- revocation (withdrawal, exclusion, re-consent);
- secondary suppression, with the pure rule and through the API;
- the site threshold for generation (4 sites in Grenada), with quality exclusions counted;
- the application role being denied access to the tables;
- synthetic exclusion in both directions.

## 8. Not built (remaining work)

| Item | Estimate |
|---|---|
| Transition UI for preview, submission and review, and an Operations/Energy settings page for consent. Today: API only | 3–5 days |
| A dominance rule and per-jurisdiction thresholds, decided with the statistics office | 1–2 days after the decision |
| More indicators (connector availability, installed charging capacity) with definitions agreed by the institution | 1–2 days each |
| A legal agreement, data-protection review and institutional mandate | Institutional; not software |
| Any route from an accepted contribution into published national statistics: a method decision by the institution, a dataset kind and indicator rules | Not designed; needs explicit approval |
