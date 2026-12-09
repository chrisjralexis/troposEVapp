# Tropos Systems: current status (authoritative)

**This is the one place that states where the ecosystem stands.** Phase reports and older readiness documents record history; where they disagree with this page, this page wins.

**Last updated:** Phase C.9.1, 9 December 2026 ([report](qa/phase-c9.1-report.md)).
**Branch:** `release/1.0`, version **1.0.0-rc.1** (release candidate). Draft consolidation PR **#26** targets `main` and contains every phase. The earlier stacked PRs (#1–#25) end at C.8. **Nothing is merged into `main`, tagged, published or deployed**: those steps wait for the owner ([owner action register](qa/owner-action-register.md)).

**Which code a demonstration is running:** `npm run demo` prints the git revision. The API reports it at `http://localhost:4000/v1/meta` as `"build"`. Compare it with `git log -1 --format=%h` on the branch you expect.

## Products

| Product | What works (tested) | Simulated or not connected | Not built |
|---|---|---|---|
| **Tropos Core** (API, PostgreSQL with RLS) | Tenancy and RLS; **database TLS required in staging and production (C.9.0)**; **resolved deployment configuration validated in CI (C.9.0)**; invitations (organisations and Transition) with renewal; roles; audit; entitlements; jobs with retry and failure view; **transactional message outbox** (encrypted invitation links, retries, rate limits, admin view); server-side OIDC sign-in through the web servers, tested in a browser with a mock IdP; backup and restore verified; container images; OpenAPI contract and privileged-path inventory enforced by tests | Development sign-in in the demo. A production identity provider is not selected. E-mail provider **off**: an **SMTP reference adapter (C.9.0)** exists, tested against a fake server only | A chosen e-mail provider, bounce webhook (doc 77) |
| **Tropos Operations** | **First tariff of a site published from the UI (C.9.0)**; platform AI controls (budgets, removal, usage resolution); invitation acceptance in the browser (C.7.5); messages panel for platform administrators; charging network, sessions, tariffs, disputes and refunds (simulated payments); support cases with assignment, history, resolution and stale-update protection; charger maintenance from alarm to closed work order; fleet (vehicles, CSV import, assignments, readiness); organisation onboarding, subscriptions, users and roles; platform console (approvals, incidents, jobs); reporting consent; Getting started checklist | Chargers (simulator; CSMS frames ingested); payments (sandbox) | Host revenue-share onboarding |
| **Tropos Energy** | Monitoring, analytics with **hand-verified KPIs and honest provenance (C.9.0)**, **Energy Copilot card (C.9.0, demo model)**, reports with sign-off, work orders with an enforced lifecycle, inspections, documents, **reporting consent for Energy-only customers (C.7.4)**, accessibility at all swept widths | Vendor connectors built read-only and off (Huawei; SolarEdge, Victron, Fronius simulated) | Live connector verification (pilot P1, [91](91-pilot-packages.md)); Solis, Sungrow, Growatt, Sigenergy planned |
| **Tropos Driver** (Expo; web build tested) | Charging journeys, wallet, map, garage, notifications, interruption messaging | Payments, OEM telematics | Native device testing and store builds; per-person analytics, home charging |
| **Tropos Transition** | Submissions with validation; review, approval and publication by different people; MRV indicators with a verification matrix; NDC tracker; regional comparison; jurisdiction onboarding; institutional invitations **with an identity provider for brand-new users, renewal and e-mail (C.7.2–C.7.3)**; commercial contributions (disabled by default) | Synthetic demonstration jurisdictions only | Fiscal-year periods; retiring a used electricity system |
| **Tropos Intelligence** | AI gateway: budgets, reservations, alerts, emergency switch, metadata-only metering; **C.9.0 fixes AI-01–AI-06**; **Anthropic adapter (off)** tested against a mock server | In-process mock model (demo only) | Any approved external AI use (OA-16, OA-17, OA-31); per-model settlement for fallbacks |
| **Corporate website** | Static 11-page site with honest status labels (C.9.0) | — | Publication (built `noindex`; OA-26) |
| **Cross-product reporting** | Consent, aggregation with disclosure control (C.6.0; revisions frozen by default, consent revalidation and response metadata controls in C.7.1), review, interfaces (C.6.3, Energy C.7.4) | **Disabled by default; production refuses it** | An approved disclosure policy; a revision policy; legal agreements |

## C.9.1 in one paragraph

* **Release engineering (prepared, not approved):** the release workflow is pinned and verifies CI for the exact commit, and the dry run has been rehearsed. It currently **blocks** on 9 unfixed Debian OS findings, which await REAP's decision (OA-32).
* **Security and deployment:** the staging security settings can no longer be overridden from the environment, and database TLS is proven by negative tests.
* **Local rehearsal:** the full hardened stack was rehearsed locally: onboarding under enforced entitlements, real ClamAV scanning, tenant isolation, backup and restore, restart, and rollback. The rehearsal found and fixed a rollback defect (RB-01).
* **Capacity:** measured locally: 4 vCPU / 8 GB is enough for closed beta.
* **Owner package:** infrastructure budgets ([93](93-infrastructure-schedule-and-budget.md)), identity and e-mail activation ([94](94-identity-and-email-activation.md)), integration activation ([95](95-integration-activation-register.md)), and a prioritised owner register.
* **Live staging:** not started. It needs REAP's approval and accounts (Gate C).

## Readiness gates (C.9.0 assessment, updated in C.9.1)

| Gate | State | Why |
|---|---|---|
| Internal demonstration | **Ready** | All four apps and the API run from `npm run demo` with synthetic data and labelled personas. Every journey in the demo guide has a browser test |
| Release candidate | **Prepared, not approved** | `release/1.0` at 1.0.0-rc.1, manifest, SBOM, licences, pinned inactive image workflow and exact release sequence ([79 §10](79-release-manifest-and-consolidation.md)). Needs OA-32 (vulnerability decision), OA-01 (merge), OA-07 (tag) and OA-24 |
| Software implementation completeness | **Substantially complete for a controlled pilot** | Remaining software work is in `qa/remaining-developer-work.md` (about 50–85 engineer-days before controlled production); most items depend on external decisions or providers |
| Developer handover | **Ready for a professional team** | Handbook; current status (this page); generated API, schema and client references; checkpoint and resume notes; staging setup guide; pilot acceptance packages; tests run locally and in CI |
| Controlled closed beta | **Not yet** | Software for sign-in, invitations and e-mail is in place and tested against mocks. Still blocked by: choosing and configuring a production identity provider, an e-mail provider (OA-19), owner-controlled hosting with a verified backup drill there ([90](90-owner-domain-and-hosting-guide.md)), an independent penetration test (OA-21), a manual accessibility review (OA-28), and named incident ownership (OA-27) |
| Operational deployment | **Not yet** | No owner-controlled hosting, monitoring, on-call or incident ownership |
| Commercial readiness | **Not yet** | No payment provider, prices or agreements; no real charger, inverter or vehicle integration verified; no customer acceptance test |

Passing CI does not change any of these gates.

## External dependencies outstanding

1. A production identity provider, with MFA for privileged roles.
2. Owner-controlled hosting, with backups verified in that environment.
3. An independent penetration test.
4. Privacy, data-protection and legal approvals, including any commercial-to-government data sharing.
5. Institutional approval of reporting methodology and disclosure policy.
6. Real charger (CSMS), inverter and vehicle integrations, under authorised test plans.
7. Payment provider selection and verification.
8. Native mobile builds and device testing (Expo v57 review).
9. Operational ownership and incident response.
10. Customer pilot acceptance testing.

## Where to look

| Need | Document |
|---|---|
| Start developing | [handbook/README.md](handbook/README.md) |
| Run a demonstration | [demo-guide.md](demo-guide.md) |
| Open defects and their history | [qa/consolidated-defect-register.md](qa/consolidated-defect-register.md) |
| Remaining work with estimates | [qa/remaining-developer-work.md](qa/remaining-developer-work.md) |
| Progress by phase and how to resume | [qa/development-progress.md](qa/development-progress.md) |
| Latest phase report | [qa/phase-c9.1-report.md](qa/phase-c9.1-report.md) (previous: [C.9.0](qa/phase-c9-report.md)) |
| Staging budget, identity and e-mail, integration activation | [93](93-infrastructure-schedule-and-budget.md), [94](94-identity-and-email-activation.md), [95](95-integration-activation-register.md) |
| Release candidate, manifest and release notes | [79](79-release-manifest-and-consolidation.md), [92](92-release-notes-1.0.0-rc.1.md) |
| Owner actions (single register) | [qa/owner-action-register.md](qa/owner-action-register.md) |
| Owner's domain and hosting guide | [90-owner-domain-and-hosting-guide.md](90-owner-domain-and-hosting-guide.md) |
| Pilot packages (all products) | [91-pilot-packages.md](91-pilot-packages.md) |
| Roadmap with dependencies | [89-roadmap-c9-to-e.md](89-roadmap-c9-to-e.md#dependency-graph-c90) |
| Set up staging | [78-staging-setup-guide.md](78-staging-setup-guide.md) |
| E-mail and messages | [77-transactional-communications.md](77-transactional-communications.md) |
| Integration acceptance procedures (C.7) | [qa/c7-pilot-readiness-matrix.md](qa/c7-pilot-readiness-matrix.md) |
| Cross-product reporting methodology | [75-cross-product-reporting.md](75-cross-product-reporting.md) |
| Pilot pathways | [76-pilot-pathways.md](76-pilot-pathways.md) |
| Integrations and their verification level | [82-api-guide-and-integration-register.md](82-api-guide-and-integration-register.md) (supersedes 54) |

**Historical documents**, superseded and kept for the record:
- `63-feature-readiness.md` and `65-phase6-roadmap.md` (Phase 6);
- `54-integration-register.md` (use 82);
- the "Readiness summary" of `qa/c7-pilot-readiness-matrix.md` (use the [C.9.0 product assessment](qa/phase-c9-report.md#3-product-by-product-assessment));
- the phase reports.

Use this page, the remaining-work register and the owner action register instead.
