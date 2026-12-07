# Tropos Systems: current status (authoritative)

**This is the one place that states where the ecosystem stands.** Phase reports and older readiness documents record history; where they disagree with this page, this page wins.

**Last updated:** Phase C.7, 7 December 2026.
**Branch:** `feature/tropos-c7-pilot-assurance`. The pull requests are stacked: … #22 (C.5) → #23 (C.6) → #24 (C.7, draft). Nothing is merged into `main`.

**Which code a demonstration is running:** `npm run demo` prints the git revision. The API reports it at `http://localhost:4000/v1/meta` as `"build"`. Compare it with `git log -1 --format=%h` on the branch you expect.

## Products

| Product | What works (tested) | Simulated or not connected | Not built |
|---|---|---|---|
| **Tropos Core** (API, PostgreSQL with RLS) | Tenancy and RLS; invitations (organisations and Transition) with renewal; roles; audit; entitlements; jobs with retry and failure view; **transactional message outbox** (encrypted invitation links, retries, rate limits, admin view); server-side OIDC sign-in through the web servers, tested in a browser with a mock IdP; backup and restore verified; container images; OpenAPI contract and privileged-path inventory enforced by tests | Development sign-in in the demo. A production identity provider is not selected. E-mail provider **off** (messages recorded as not configured) | A real e-mail/SMS provider adapter and bounce webhook (doc 77) |
| **Tropos Operations** | **Invitation acceptance in the browser (C.7.5)**; messages panel for platform administrators; charging network, sessions, tariffs, disputes and refunds (simulated payments); support cases with assignment, history, resolution and stale-update protection; charger maintenance from alarm to closed work order; fleet (vehicles, CSV import, assignments, readiness); organisation onboarding, subscriptions, users and roles; platform console (approvals, incidents, jobs); reporting consent; Getting started checklist | Chargers (simulator; CSMS frames ingested); payments (sandbox) | Host revenue-share onboarding |
| **Tropos Energy** | Monitoring, analytics, reports with sign-off, work orders with an enforced lifecycle, inspections, documents, **reporting consent for Energy-only customers (C.7.4)**, accessibility at all swept widths | Vendor connectors built read-only and off (Huawei, SolarEdge) | Live connector verification (pilot package 2) |
| **Tropos Driver** (Expo; web build tested) | Charging journeys, wallet, map, garage, notifications, interruption messaging | Payments, OEM telematics | Native device testing and store builds; per-person analytics, home charging |
| **Tropos Transition** | Submissions with validation; review, approval and publication by different people; MRV indicators with a verification matrix; NDC tracker; regional comparison; jurisdiction onboarding; institutional invitations **with an identity provider for brand-new users, renewal and e-mail (C.7.2–C.7.3)**; commercial contributions (disabled by default) | Synthetic demonstration jurisdictions only | Fiscal-year periods; retiring a used electricity system |
| **Cross-product reporting** | Consent, aggregation with disclosure control (C.6.0; revisions frozen by default, consent revalidation and response metadata controls in C.7.1), review, interfaces (C.6.3, Energy C.7.4) | **Disabled by default; production refuses it** | An approved disclosure policy; a revision policy; legal agreements |

## Readiness gates (C.7 assessment)

| Gate | State | Why |
|---|---|---|
| Internal demonstration | **Ready** | All four apps and the API run from `npm run demo` with synthetic data and labelled personas. Every journey in the demo guide has a browser test |
| Software implementation completeness | **Substantially complete for a controlled pilot** | Remaining software work is in `qa/remaining-developer-work.md`; most items depend on external decisions or providers |
| Developer handover | **Ready for a professional team** | Handbook; current status (this page); generated API, schema and client references; checkpoint and resume notes; staging setup guide; pilot acceptance packages; tests run locally and in CI |
| Controlled closed beta | **Not yet** | Software for sign-in, invitations and e-mail is now in place and tested against mocks. Still blocked by: choosing and configuring a production identity provider, an e-mail provider (DEC-C6-01), owner-controlled hosting with a verified backup drill there (`78-staging-setup-guide.md`), an independent penetration test, and named incident ownership |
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
| Latest phase report | [qa/phase-c7-report.md](qa/phase-c7-report.md) |
| Set up staging | [78-staging-setup-guide.md](78-staging-setup-guide.md) |
| E-mail and messages | [77-transactional-communications.md](77-transactional-communications.md) |
| Pilot readiness and acceptance packages | [qa/c7-pilot-readiness-matrix.md](qa/c7-pilot-readiness-matrix.md) |
| Cross-product reporting methodology | [75-cross-product-reporting.md](75-cross-product-reporting.md) |
| Pilot pathways | [76-pilot-pathways.md](76-pilot-pathways.md) |
| Integrations and their verification level | [54-integration-register.md](54-integration-register.md) |

`63-feature-readiness.md` and `65-phase6-roadmap.md` are **historical** (Phase 6). Use this page and the remaining-work register instead.
