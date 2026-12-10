# Remaining developer work (living register)

Work a professional team still needs to do before controlled production, with indicative effort.

**About the estimates:** they are in engineer-days for an experienced full-stack engineer who knows TypeScript and PostgreSQL. They are planning ranges, not quotes, and exclude procurement, legal and vendor lead times.

**Classification:**
- **Tested:** implemented and independently tested.
- **Partial:** implemented, partially tested.
- **Simulated:** prototype or simulated.
- **Blocked:** blocked externally.
- **Not built:** not implemented.

## A · Required before controlled production

| # | Item | Today | Needs | Estimate |
|---|---|---|---|---|
| A1 | Identity provider (OIDC) with MFA for privileged roles | Partial: **C.7.2**: browser sign-in completed server-side by the BFF (C7-07 fixed); new-user invitation journeys (Transition and organisations) tested in a browser with a mock IdP; no real IdP | Choose and configure the IdP (staging guide §5); register redirect URIs; repeat `npm run test:e2e:oidc`-equivalent checks against it | 3–5 |
| A2 | Payment provider | Simulated: sandbox capture, refunds, reconciliation | Provider agreement; real checkout and webhooks with signature verification; settlement import; PCI scope review; production key handling | 10–15 |
| A3 | Charger connectivity (OCPP via CitrineOS) | Simulated: OCPP simulator and CSMS frame ingestion tested | Real hardware bench tests, firmware matrix, failure recovery on site; commissioning procedure | 10–20, plus hardware |
| A4 | Invitation and notification e-mail/SMS delivery | Partial: **C.7.3** outbox, encrypted secrets, templates, retries, rate limits, admin view; **C.9.0 SMTP reference adapter** (mock-tested, off) | Provider choice (OA-19); an HTTP-API adapter with an idempotency key if the provider offers one; signed bounce/complaint webhook; DNS (SPF/DKIM/DMARC); staging test to REAP inboxes (doc 77 §3) | 1–3 |
| A5 | Trial-expiry and pre-subscription seat policy (POLICY-01/02) | Decision pending | Owner decision; then about 1 day to apply in `decideEntitlement`, plus tests | 1–2 after the decision |
| A6 | Hosting, staging and production | Partial: Docker image and two container smokes in CI; **C.7.6** staging setup guide (`78-staging-setup-guide.md`), Caddy and Dokploy notes, local disposable rehearsal | Provision staging (REAP accounts), run the guide end to end, backup drill in the target environment | 6–10 |
| A7 | Security review and penetration test | Partial: internal reviews, RLS tests, secret scanning | Independent penetration test; fix findings | 5–10, plus vendor |
| A8 | Native apps (Driver) | Partial: web export tested at 5 widths and with Pixel 7 emulation; EAS configuration checked; **C.9.2:** Android and iOS prebuild clean, static native-config validator with a `--release` mode; **no device testing** | Review against the Expo v57 docs; Apple and Google developer accounts, signing, store listings; an iOS development profile (the current one targets the Android emulator); real-device tests of camera QR, push, secure storage, map WebView and deep links (C.3 report §7) | 8–12 |
| A10 | Image publication (C9-DEP-04) | **C.9.2:** promotion model: built once, verified, scanned, SBOM-checked, smoke-tested and rehearsed, then the same archive is published after approval. Check identity is verified (workflow id, repository, SHA, attempt). Inactive | Owner approval (OA-24); refresh the distroless digest (A14); first dry run on the tag | 0.5 |
| A12 | Smaller runtime image (SEC-C91-01 option B, REL-C91-02) | **Done in C.9.2:** distroless Debian 13, server-only closure of 27 packages, 1.05 GB → 320 MB, 9 → 1 HIGH ([evidence](c9.2-runtime-image-and-release-evidence.md)) | — | — |
| A14 | glibc CVE-2026-136270 in the runtime | **Done in C.9.3**: build-time Debian security overlay; CI scan 0 findings. Refresh `RUNTIME_IMAGE` when distroless is rebuilt (routine) | — | — |
| A15 | Two API replicas with a rolling update | **Done in C.9.3** (rehearsed locally: 0 errors across two rolls) | Repeat on staging (C.9.3 plan step 12) | 0.5 (staging drill) |
| A16 | REL-C92-04 (401s on restart) | **Done in C.9.3**: cause reproduced and fixed | Confirm with the real IdP on staging | — |
| A17 | CORE-C93-01: idempotency key for document uploads | **Done in C.9.4** (`8ecac33`) | — | — |
| A19 | Object-store orphan reconciliation (CORE-C94-01-R): a periodic job that lists stored objects without a document row (only reachable when a post-failure delete also fails, which raises an alert) | Not built | Job + test against the S3-compatible fixture | 0.5 |
| A18 | Update Dokploy and Traefik, and choose a current ClamAV digest at VM build (EXT-C93-01) | Findings recorded; **C.9.4 rescan**: Traefik 3.8.1 removes 31 of 38; ClamAV and Traefik keep 7 Alpine findings each (OA-42) | Deployment step, with scans recorded in acceptance | 0.25 |
| A13 | Staging acceptance on the real VM | **C.9.1:** full local rehearsal ([evidence](c9.1-deployment-rehearsal.md)); **C.9.2:** CA as a secret, edge-mode consistency, coordinated DR rehearsal, schema-compatibility policy ([evidence](c9.2-deployment-and-recovery-evidence.md)); execution plan [C.9.3](c9.3-deployment-execution-plan.md) | Run the same checks against staging; re-measure capacity; rollback by digest | 1–2 after Gate C |
| A11 | Manual accessibility review (C9-A11Y-01) | Automated sweep at 9 widths, 0 findings; **C.9.1** keyboard task journeys (A11Y-C91-01 fixed) and a manual script ([package](c9.1-accessibility-test-package.md)) | Screen-reader and keyboard walkthrough of pilot screens; fix findings | 3–5, plus reviewer |
| A9 | Identity-provider e-mail claims | Core requires the invited, verified e-mail at acceptance (C.3 INV-02) | Confirm the chosen IdP sends `email` and `email_verified` (or issues only verified addresses) | 0.5 (part of A1) |

## B · Product completion

| # | Item | Today | Estimate |
|---|---|---|---|
| B1 | Host agreement and revenue-share onboarding (C2-WF-02) | Not built (statements exist). **C.9.2: needs a policy decision first** (DEC-C92-01: basis, period, disputes, tax) | 4–6 after the decision |
| B2 | Planned-site nameplate registration (WORKFLOW-01) | Decision pending; guard kept | 2–3 after the decision |
| B3 | Transition commercial catalogue entry | Not in catalogue (owner decision; no prices) | 1–2 after the decision |
| B4 | Live public data: NASA POWER, Open Charge Map | Blocked: hosts unreachable, no OCM key; adapters fixture-tested | 3–5 once reachable, plus licence reviews |
| B5 | OEM telematics | Simulated provider only | 10+ per OEM programme |
| B8 | Driver help and contact content (UX-01) | Not built; owner to supply channel and hours | 0.5 after content |
| B9 | Accessibility at 768 px in Energy (A11Y-768-01/02); Transition's A11Y-768-03 fixed in C.4 | **Done in C.5.1** | — |
| B10 | Transition onboarding admin API and UI for jurisdictions, agencies, systems and members (ONB-01) | **Done in C.5.2** (invitations C.6.2); fiscal year and system retirement remain | see B12, B15 |
| B11 | Transition role invitations | **Done in C.6.2** (delivery by e-mail: A4) | — |
| B12 | Fiscal-year reporting convention per jurisdiction | **Done in C.9.4** (`c1637b9`): versioned, publisher-recorded, derived views | — |
| B13 | Network losses and demand indicators | Not built: needs metering inputs | 3–5 after data availability |
| B14 | Docker container smoke with the Transition profile enabled | **Done in C.5.3** (CI job `docker-transition`) | — |
| B6 | Charging interruption/reconnect, maintenance lifecycle, case assignment and failed-job-retry journeys end to end (C2-QA-01) | **Done**: API (C.5.4) and browser (C.6.1) | — |
| B15 | Retiring a used electricity system (Transition) | **Done in C.9.4** (`c1637b9`): lifecycle dates, database trigger, period-aware boundaries | — |
| B16 | Cross-product reporting: approved disclosure policy, revision policy, more indicators, Energy-app consent screen | Tested slice, disabled (C.6.0, C.6.3); see docs/75 | 2–4 software after the decisions |
| B18 | Energy integrations beyond Huawei and CSV: SolarEdge, Victron, Fronius/SunSpec live; Solis, Sungrow, Growatt, Sigenergy | Specification-reviewed, simulated or planned (C.9.0 register §3) | 5–10 per brand after documentation and an account |
| B19 | AI: per-model settlement and approved fallbacks (C9-AI-01); evaluation set for the Copilot | Single model, no fallback. C.9.2 added evidence-figure validation, rate preflight and in-flight revocation | 3–5 |
| B20 | Indexes for fleet vehicles and AI usage at larger scale (C9-PERF-01) | Sequential scans, fast at tier X | 0.5 when needed |
| B21 | Persisted advisory fleet charging plan (OPS-C93-01): versioned snapshots, acceptance and audit; never controls chargers | **Done in C.9.4** (`0f72746`) | — |
| B22 | Driver development-client build profile (`expo-dev-client`) and first internal builds | Validator passes; release mode waits for OA-35 | 1–2 after OA-35 |
| B23 | Copilot structured claims (bind each figure to its cited reference's label and unit) and an evaluation set | **Partly done in C.9.4** (`b9b63de`): unit-aware figure check and a 16-case evaluation set. Semantic claims ("doubled", "below expected") not checked | 1–2 (C.10) |
| B7 | Driver per-person analytics | **C.9.3** charging summary; **C.9.4** provenance fix and manual home-charging log. Referrals and car-derived figures not built | 2–4 |
| B17 | Resumed OCPP transaction after a communications gap (DEC-C5-02) | Interrupted until the transaction ends | 1–2 after the decision |
| B24 | Energy weather-adjusted performance (expected vs actual with irradiance or satellite data) | Not built: expected yield uses a fixed reference yield | 3–5 (C.10) |
| B25 | Site-level decommissioning in Energy (device replacement exists) | Not built | 1–2 |
| B26 | Energy commissioning: attach evidence per item in the UI (API supports it) | API done in C.9.4; UI sets results only | 0.5–1 |

## C · Programme phases

C.5 to C.9.4 (engineering) are complete (see `development-progress.md`). The order of the remaining work, with its dependencies, is in the [roadmap](../89-roadmap-c9-to-e.md#dependency-graph-c90).

## Totals (C.9.0)

| Group | Engineering estimate | Mostly waiting on |
|---|---|---|
| A, required before controlled production (A1–A11) | about 50–85 engineer-days, plus hardware and vendors | owner accounts and decisions (OA-09 … OA-21) |
| B, open product-completion items | about 30–52 engineer-days, plus 5–10 per additional energy brand (B18) and 10+ per telematics programme (B5) | owner decisions and vendor documentation |
| Pilot-specific start-up work | see [91](../91-pilot-packages.md#effort-to-make-each-pilot-startable-engineering-excluding-owner-lead-times) | |

These are planning ranges, not quotes. Most of the elapsed time will be owner and vendor lead time, not engineering.

## Totals and split (C.9.2)

**Shared** work serves every product: Core, deployment, identity, e-mail, security, release. **Product-specific** work serves one product.

| Group | Shared (engineer-days) | Product-specific (engineer-days) |
|---|---|---|
| A, required before controlled production | **About 22–41:**<br>• A1 identity 3–5<br>• A4 e-mail 1–3<br>• A6/A13 hosting and acceptance 7–12<br>• A7 penetration-test fixes 5–10<br>• A10/A14 release 0.75<br>• A15 replicas 1–2<br>• A16 0.5–1<br>• A11 accessibility 3–5<br>• A5 policy 1–2 | **About 28–47:**<br>• A2 payments 10–15 (Operations/Driver)<br>• A3 chargers 10–20 (Operations)<br>• A8 native apps 8–12 (Driver) |
| B, product completion | **About 4–7:**<br>• B16 cross-product reporting 2–4<br>• B20 indexes 0.5<br>• B19 AI part, shared gateway 1–2 | **About 28–48**, plus 5–10 per extra energy brand and 10+ per OEM programme:<br>• Energy: B18 per brand 5–10; B2 2–3<br>• Operations: B1 4–6; B17 1–2<br>• Driver: B7 6–10; B8 0.5; B5 per OEM 10+<br>• Transition: B12 2–4; B13 3–5; B15 1–2; B3 1–2<br>• Intelligence: B19 Copilot evaluation 2–3 |

The critical path to the **first live Energy pilot** needs only:
* the shared A items for staging (A1, A4, A6/A13, A10/A14);
* Energy start-up work ([91](../91-pilot-packages.md)).

That is about **15–30 engineer-days**: 12–21 shared, plus the Energy start-up. The product-specific Operations and Driver items (payments, chargers, native) can run **in parallel** after staging acceptance.

## D · Technical debt (known)

| Item | Note |
|---|---|
| Operations views are design ports with inline styles | Kept on purpose (design fidelity). A shared token layer exists for Energy and Transition; Operations adoption would be incremental |
| `services/core-api/src/modules/*` route modules are large | Split by sub-domain when next touched; routes are covered by the OpenAPI contract test |
| Three moderate dependency advisories (C9-SEC-01) | **Reviewed in C.6.5, unchanged in C.9.0 and C.9.2** (Expo 57.0.34 still pins it): a single `minimatch` 10.2.6 chain under `@expo/fingerprint` (Expo build tooling, not shipped in any server or app bundle; patterns come from project config). npm's only fix is a semver-major Expo change. Re-check on the next Expo upgrade |
| Entitlement enforcement defaults to report mode outside production | Intended; staging should run `ENTITLEMENT_MODE=enforce` for acceptance |
