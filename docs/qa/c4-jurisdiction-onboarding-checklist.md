# Tropos Transition: jurisdiction onboarding checklist (Phase C.4.3)

**What this is.** A reusable checklist for bringing one jurisdiction into Tropos Transition for an institutional pilot.

**What it is not.** It records no agreement and grants no access. Every "Owner" below is a role to be confirmed with the institutions concerned, not an assumption about who holds it.

**Legend for "How today":**
- **API/UI:** a supported product path exists.
- **Developer:** needs SQL or a code change by a developer, reviewed and audited.
- **Manual:** outside the software (agreements, letters, meetings).

## A. Before any data

| # | Item | Owner (to confirm) | How today | Done |
|---|---|---|---|---|
| A1 | Written mandate or memorandum for the pilot: scope, duration, data use, publication rights, exit and deletion | Lead ministry and REAP | Manual | ☐ |
| A2 | Data-protection review: no personal data is expected in aggregate energy statistics; confirm, and name a controller | Ministry; data-protection officer | Manual | ☐ |
| A3 | Hosting and data-residency decision, and who may operate the platform | Ministry; REAP | Manual | ☐ |
| A4 | Identity provider for government users (MFA for reviewers and publishers) | Ministry IT; REAP | Developer (OIDC configuration; remaining work A1) | ☐ |

## B. Jurisdiction configuration

| # | Item | Owner | How today | Done |
|---|---|---|---|---|
| B1 | Jurisdiction code (ISO 3166-1 alpha-2), name, and "demonstration" or "real" flag. A real jurisdiction can never hold synthetic data | REAP with the ministry | **Developer**: `transition_jurisdictions` row (no admin API) | ☐ |
| B2 | Participating agencies (statistics office, utility, regulator, energy ministry, licensing authority) | Ministry | **Developer**: `transition_agencies` | ☐ |
| B3 | Electricity systems: one per separately operated grid or island. Name, boundary note, isolated or interconnected. For Grenada the seeded `GD-MAIN`, `GD-CARRIACOU` and `GD-PM` are **synthetic** and must be confirmed | Utility; regulator | **Developer**: `transition_systems` | ☐ |
| B4 | Reporting period convention: calendar year or fiscal year; monthly where available | Statistics office | Manual. The code assumes calendar months and years | ☐ |
| B5 | Units and conventions: net generation (MWh), capacity in MW AC (DC kept separately), storage MW and MWh, diesel in litres, EV stock at period end | Utility; statistics office | Built into the templates (`/templates/:scope`) | ☐ |
| B6 | Time zone and language | Ministry | Configuration (territory registry) | ☐ |

## C. People and roles (separation of duties)

| # | Item | How today | Done |
|---|---|---|---|
| C1 | Contributors, per agency: may submit only for their own agency and jurisdiction | **Developer**: `transition_members` (no invitation flow for Transition roles yet) | ☐ |
| C2 | Reviewers: review or return. They may not act on their own submission, and the reviewer of a dataset may not also approve it (enforced in the API and the database) | Developer, as C1 | ☐ |
| C3 | Publishers: approve, then publish. They may not act on their own submission. Approval and review are always by different people, so every release involves at least the contributor, a reviewer and a different approver | Developer, as C1 | ☐ |
| C4 | Viewers (read-only, published data only) | Developer, as C1 | ☐ |
| C5 | Regional analysts: published, opted-in data only, never row-level | **Developer**: `transition_regional_members` | ☐ |
| C6 | At least two distinct people for review and publication, or the workflow cannot complete | Manual | ☐ |

## D. Data ownership, sources and methods

| # | Item | How today | Done |
|---|---|---|---|
| D1 | Data owner per dataset kind (generation, capacity, projects, EV, NDC, policy) and its source register entry | Manual; record in the submission's evidence reference | ☐ |
| D2 | Methodology approval: every method is **draft**. An approval needs the institution's decision reference | API: `POST /method-decisions` and `/confirm` (two different people) | ☐ |
| D3 | Emission factor: the diesel factor is **unverified**; confirm a national factor or keep the label | Manual, then a developer adds it to the factor register | ☐ |
| D4 | NDC targets: entered only from the published NDC text, with the reference; no targets are invented | API: policy and NDC submissions | ☐ |
| D5 | Data quality expectations: completeness per system, declaration of "not applicable" and confirmed zeros | Templates and validation preview (API/UI) | ☐ |

## E. Regional sharing

| # | Item | How today | Done |
|---|---|---|---|
| E1 | Opt-in to regional comparison, decided by the ministry and recorded | API: `POST /jurisdictions/:code/sharing` (audited) | ☐ |
| E2 | Which indicators may be compared; comparability is assessed per indicator (C.4 MRV-03) | Built in | ☐ |

## F. Before the first publication

| # | Item | Done |
|---|---|---|
| F1 | Template downloaded, CSV prepared, preview clean (no errors; warnings understood) | ☐ |
| F2 | Submission → review → approval → publication by different people; the release manifest is generated | ☐ |
| F3 | Report and evidence export checked by the data owner | ☐ |
| F4 | Correction rehearsal: a correction creates a new version; the earlier release stays reproducible | ☐ |
| F5 | Backup and restore rehearsal in the target environment | ☐ |

## Gaps that need a developer today

- **No administration API or CLI** for jurisdictions, agencies, systems or Transition members (B1–B3, C1–C5): each onboarding needs reviewed SQL. Estimate: 3–5 days for an audited admin API with separation-of-duties checks, plus 1–2 days of UI.
- **No invitation flow** for Transition roles: the Core invitation flow covers organisation roles, not jurisdiction memberships.
- **Calendar periods only.** Fiscal-year reporting would need a period convention per jurisdiction.
