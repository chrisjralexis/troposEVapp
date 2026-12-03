# 64 · Risk register (updated Phase 5.5, 3 Dec 2026)

This register replaces the scattered risk notes in the phase reports.

- **Likelihood and impact:** L (low), M (medium), H (high), judged for the **next stage of use**, not for today's sandbox.
- **Owner:** the party who must act, either Eng (engineering) or REAP.
- **Status:** Open, Mitigated (controls in place, residual risk accepted until the next review) or Closed.

## Closed or mitigated in Phase 5.5

| ID | Risk | Was | Now | Evidence |
|---|---|---|---|---|
| R-01 | Charging concurrency across API instances: CSMS frames for one charger processed in parallel | Open, release-blocking for multi-instance | **Closed** for several API instances on one database: per-charger advisory lock in one transaction per frame | `csms-multi-instance` (PostgreSQL; fails without the lock) |
| R-02 | Duplicate money movements under concurrent retries (one idempotency key credited six times) | Found in Phase 5.5 (reproduced) | **Closed:** claim-first idempotency plus database uniqueness on payments and ledger entries | `concurrency`, `financial-integrity`, migration 0021 |
| R-03 | A driver holds two active sessions (two instances or double taps) | Found in Phase 5.5 (reproduced) | **Closed:** reservation before dispatch plus a per-driver unique index | `concurrency` |
| R-04 | Personal vehicles visible to other members of the driver's tenant | Found in Phase 5.5 | **Closed:** RLS (0022) | `security-audit` (fails without 0022) |
| R-05 | Drivers could not read their own payment status (sessions showed "unpaid") | Found in Phase 5.5 | **Closed:** payer-read policy (0023) | `spending` |
| R-06 | Reports used UTC days: an evening session in Grenada counted on the wrong day or month | Open (Phase 5.4 limitation) | **Closed:** site or territory local periods throughout | `local-periods`, `spending`, shared `periods` |
| R-07 | Mixed currencies summed into one Driver total | Open (Phase 5.4 limitation) | **Closed:** grouped by currency; no conversion exists | `spending`, `live-driver` |
| R-08 | Throughput regression from per-call time-zone formatters | Found in Phase 5.5 acceptance | **Mitigated:** formatter cache; 6 % residual from provenance lookups is documented | Progress doc §8 |

## Open

| ID | Risk | L | I | Owner | Mitigation, next step |
|---|---|---|---|---|---|
| R-10 | **No independent penetration test.** All security testing so far is internal | M | H | REAP (commission), Eng (fix) | Commission one before a closed beta with real money or personal data. Scope: API, RLS, sessions, uploads, webhooks, Driver web build |
| R-11 | **No real CSMS or charger tested.** OCPP behaviour of real hardware is unknown (timeouts, firmware quirks, meter values) | H | H | REAP (hardware, site), Eng | Hardware-in-the-loop test plan (docs/48) on one charger in staging before any field use. Live charging stays disabled |
| R-12 | **No payment provider.** Settlement, refunds, chargebacks and reconciliation are untested against a real provider. Exactly-once execution at a provider cannot be claimed | H | H | REAP (choose provider, merchant account), Eng | Provider sandbox integration with provider idempotency keys and webhook reconciliation. Tax-invoice format confirmed with REAP's accountant |
| R-13 | **Nothing provisioned:** IdP, hosting, backups with point-in-time recovery, alerting, secret manager | H | H | REAP (accounts), Eng | Phase 6 Stage A: private staging, then the Energy pilot. Costs in docs/43 and docs/65 |
| R-14 | **No native build tested on real phones.** Safe areas, font scaling, screen readers, low connectivity | H | M | REAP (Apple and Google accounts), Eng | TestFlight and internal Android track; device test pass; field test in Carriacou |
| R-15 | **Vendor data accuracy unverified.** Huawei and other connectors tested only against recorded or fake responses | M | H | REAP (portal access, site), Eng | The ±2 % parallel validation in docs/56 on the REAP facility |
| R-16 | **Single process measured only.** Capacity on target infrastructure unknown | M | M | Eng | Load test in staging at the expected pilot volume, with alert thresholds |
| R-17 | **Legal and regulatory positions not confirmed:** data protection (Grenada), consumer terms, tax invoices, retention periods | M | H | REAP (counsel, accountant) | Owner decisions listed in the Phase 5.5 report. Nothing is presented as a regulatory conclusion |
| R-18 | **Large front-end modules** (`OpsApp.tsx`, Driver `AppState.tsx`) slow safe change | M | M | Eng | View-model split behind component tests |
| R-19 | **Pre-5.5 data could violate 0021's unique indexes** on a database that existed before this phase | L | M | Eng, REAP (finance decision on any duplicates) | Pre-upgrade checks (progress doc §8). The migration fails safely if violated |
| R-20 | **Emission factor and savings methodology are estimates** (factor vintage 2010–12) | M | M | REAP | Confirm the factor and the method source before external reporting. Values are labelled as estimates |
| R-21 | **Key-person dependency:** most code written in AI-assisted sessions with one owner reviewing | M | H | REAP | Human senior engineer review of the stack before production, using this handover package |
| R-22 | **Map, routing and push providers not licensed** | M | L | REAP | Choose providers; configuration already supports them |
| R-23 | **ClamAV and object storage never run for real** (protocol and signing tested with fakes only) | L | M | Eng | Exercise both in staging (Phase 6 A) |
