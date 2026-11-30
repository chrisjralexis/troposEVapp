# Tropos developer onboarding package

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

Operations-specific prototype documentation from the original handoff remains in
[`apps/operations/docs/`](../apps/operations/docs/).
