# Tropos developer onboarding package

> **Start with [62-developer-handover.md](62-developer-handover.md)**, the authoritative index (Phase 5.5). The table below lists every document in the order it was written.

Read in order. Each document states what is **implemented**, **simulated**,
**proposed** or **awaiting authorisation**.

| # | Topic | Document |
|---|---|---|
| 1–3 | Executive overview · products & users · application inventory | [01-overview.md](01-overview.md) |
| 4–5 | Architecture diagrams · repository structure · technology decisions | [02-architecture.md](02-architecture.md), [adr/](adr/) |
| 6 | Shared data model & database schema · data standards | [03-data-model.md](03-data-model.md), [standards/DATA-STANDARDS.md](standards/DATA-STANDARDS.md) |
| 7 | API documentation | [04-api.md](04-api.md), [api/openapi.yaml](api/openapi.yaml) |
| 8 | Security, privacy & data governance | [05-security-privacy.md](05-security-privacy.md) |
| 9 | Integration architecture (OCPP, inverters, vehicles, payments) | [06-integrations.md](06-integrations.md) |
| 10–11 | Dependencies & licensing | [07-dependencies-licensing.md](07-dependencies-licensing.md) |
| 12–15 | Local, Replit, mobile & deployment guides | [08-setup.md](08-setup.md) |
| 16 | Testing procedures & results | [09-testing.md](09-testing.md) |
| 17 | Feature-readiness matrix (before vs after) | [10-readiness-matrix.md](10-readiness-matrix.md) |
| 18–21 | Limitations · technical debt · backlog · acceptance criteria | [11-backlog.md](11-backlog.md) |
| 22–25 | Effort & budget · recruitment · beta plan · launch roadmap | [12-plan.md](12-plan.md) |
| Phase 2 | Operations port, wiring & UAT | [13-operations-parity.md](13-operations-parity.md) |
| Phase 2 | Tropos Energy design integration & asset management | [14-energy.md](14-energy.md) |
| Phase 2 | Tropos Driver API completion & state structure | [15-driver.md](15-driver.md) |
| Phase 2 | Interoperability scenarios A–E | [16-interoperability.md](16-interoperability.md) |
| Phase 2 | Security pack (threat model, checklist, DPIA, incident response, backup) & readiness gates A–E | [17-release-gates.md](17-release-gates.md) |
| Phase 2 | Branches & merge sequence | [18-merge-sequence.md](18-merge-sequence.md) |
| Phase 2 | Staging templates (not provisioned) | [../deploy/README.md](../deploy/README.md) |
| **Start here (Phase 3)** | Developer onboarding guide | [29-developer-onboarding.md](29-developer-onboarding.md) |
| Phase 3 | Privacy pack: data inventory, retention, rights, DPIA, incident response | [19-privacy.md](19-privacy.md) |
| Phase 3 | Environments (demo/staging/production), deployment and Replit | [20-environments.md](20-environments.md) |
| Phase 3 | Payments (provider-neutral, simulator) | [21-payments.md](21-payments.md) |
| Phase 3 | Solar/storage vendor connectors and verification status | [22-vendor-integrations.md](22-vendor-integrations.md) |
| Phase 3 | Vehicle telematics and eligibility procedure | [23-telematics.md](23-telematics.md) |
| Phase 3 | OCPP strategy and CSMS build-vs-buy | [24-ocpp-csms.md](24-ocpp-csms.md) |
| Phase 3 | Structured security review | [25-security-review.md](25-security-review.md) |
| Phase 3 | Feature-status matrix (six categories) | [26-feature-status.md](26-feature-status.md) |
| Phase 3 | Closed-beta handbook | [27-beta-handbook.md](27-beta-handbook.md) |
| Phase 3 | Production launch checklist | [28-launch-checklist.md](28-launch-checklist.md) |
| Phase 3 | **Final report (14 sections)** | [30-phase3-report.md](30-phase3-report.md) |
| Phase 3 | Gate reassessment · effort re-estimate · backlog status | [17-release-gates.md](17-release-gates.md), [12-plan.md](12-plan.md), [11-backlog.md](11-backlog.md) |
| **Phase 4** | **Final report (22 sections)** | [40-phase4-report.md](40-phase4-report.md) |
| Phase 4 | Independent engineering audit (A-01–A-26) | [41-engineering-audit.md](41-engineering-audit.md) |
| Phase 4 | Deployment: container, compose, CI smoke, rollback | [42-deployment.md](42-deployment.md) |
| Phase 4 | Infrastructure options and monthly cost model | [43-infrastructure-costs.md](43-infrastructure-costs.md) |
| Phase 4 | Huawei FusionSolar integration (REAP facility) | [45-huawei-fusionsolar.md](45-huawei-fusionsolar.md) |
| Phase 4 | Energy vendor roadmap | [46-energy-vendor-roadmap.md](46-energy-vendor-roadmap.md) |
| Phase 4 | Caribbean expansion and regional configuration | [47-caribbean-expansion.md](47-caribbean-expansion.md) |
| Phase 4 | CSMS integration layer and HIL protocol | [48-csms-integration.md](48-csms-integration.md) |
| Phase 4 | SaaS commercial structure (no prices, no billing) | [49-saas-commercial.md](49-saas-commercial.md) |
| Phase 4 | Performance scale tests and indexes | [50-performance.md](50-performance.md) |
| Phase 4 | Closed-beta package (test cases, severity, escalation) | [51-beta-package.md](51-beta-package.md) |
| Phase 4 | Payments additions, provider assessment · revised work breakdown · feature matrix · backlog | [21-payments.md](21-payments.md), [12-plan.md](12-plan.md), [26-feature-status.md](26-feature-status.md), [11-backlog.md](11-backlog.md) |
| **Phase 5** | **Completion report (20 sections, readiness gates, USD/XCD)** | [phase5-completion-report.md](phase5-completion-report.md) |
| Phase 5 | Capabilities and deployment profiles (energy-only production) | [52-capabilities.md](52-capabilities.md) |
| Phase 5 | Energy data integrity, CSV import/export, maintenance acknowledgement | [53-energy-data.md](53-energy-data.md) |
| Phase 5 | Integration verification register and levels | [54-integration-register.md](54-integration-register.md) |
| Phase 5 | Driver maps, routing providers and offline behaviour | [55-driver-maps-offline.md](55-driver-maps-offline.md) |
| Phase 5 | Huawei facility pilot preparation and ±2 % parallel-validation procedure (not performed) | [56-huawei-pilot-plan.md](56-huawei-pilot-plan.md) |
| Phase 5 | **Reference matrices (generated):** roles × permissions, profiles × capabilities, register, settings | [57-reference.md](57-reference.md) |
| Phase 5 | Operations runbook: backup, RPO/RTO, alert thresholds, incident response | [58-operations-runbook.md](58-operations-runbook.md) |
| Phase 5 | Hosting architecture: Grenada pilot and regional growth | [59-hosting-architecture.md](59-hosting-architecture.md) |
| Phase 5 | Pilot and beta programme: separate phases | [60-beta-programme.md](60-beta-programme.md) |
| Phase 5 | Audit (P5-01–P5-11) · feature matrix · backlog · SBOM and licences | [41-engineering-audit.md](41-engineering-audit.md), [26-feature-status.md](26-feature-status.md), [11-backlog.md](11-backlog.md), [sbom/licences.md](sbom/licences.md) |
| **Phase 5.2** | **Integrity and reliability: completion report** · progress checkpoint | [phase5.2-completion-report.md](phase5.2-completion-report.md), [phase5.2-progress.md](phase5.2-progress.md) |
| **Phase 5.3** | **Enterprise experience: completion report** · progress checkpoint | [phase5.3-completion-report.md](phase5.3-completion-report.md), [phase5.3-progress.md](phase5.3-progress.md) |
| **Phase 5.4** | **Driver experience: completion report** · progress checkpoint | [phase5.4-completion-report.md](phase5.4-completion-report.md), [phase5.4-progress.md](phase5.4-progress.md) |
| **Phase 5.5** | **Ecosystem integrity and acceptance: completion report** · progress checkpoint | [phase5.5-completion-report.md](phase5.5-completion-report.md), [phase5.5-progress.md](phase5.5-progress.md) |
| **Phase 6** | **Pilot deployment and Tropos Transition: completion report** · progress checkpoint | [phase6-completion-report.md](phase6-completion-report.md), [phase6-progress.md](phase6-progress.md) |
| **Phase 6.1** | **Institutional data integrity and pilot hardening: completion report** · progress checkpoint | [phase6.1-completion-report.md](phase6.1-completion-report.md), [phase6.1-progress.md](phase6.1-progress.md) |
| Phase 6 | Release candidate · deployment runbook · Energy pilot programme · Tropos Transition · Driver native testing | [66](66-release-candidate.md), [67](67-deployment-runbook.md), [68](68-energy-pilot-programme.md), [69](69-tropos-transition.md), [70](70-driver-native-testing.md) |
| Phase 5.5 | Developer handover index · feature readiness (with evidence) · risk register · Phase 6 roadmap · demo guide · merge sequence | [62](62-developer-handover.md), [63](63-feature-readiness.md), [64](64-risk-register.md), [65](65-phase6-roadmap.md), [demo-guide.md](demo-guide.md), [18](18-merge-sequence.md) |

Operations-specific prototype documentation from the original handoff remains in
[`apps/operations/docs/`](../apps/operations/docs/).
