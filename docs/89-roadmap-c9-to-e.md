# Roadmap: C.9, C.9A, C.10, C.11, D and E (updated C.9.0)

Owner actions (OA-…) are in the [owner action register](qa/owner-action-register.md). All costs are illustrative, in USD per month unless stated.

| Phase | Goal | Deliverables | Decisions | Professional requirements | Accounts | Costs | Acceptance criteria | Security gate | Commercial goal |
|---|---|---|---|---|---|---|---|---|---|
| **C.9** Release 1.0 and private staging | One release on `main`; staging running | Consolidation merge, tag `v1.0.0-rc.1`, Dokploy staging, IdP, managed DB, backups, monitoring | OA-01…OA-14, OA-19 | DevOps review of the host | Host, DB, storage, IdP, DNS, e-mail | 45–180 | Staging acceptance S1–S12 ([80 §10](80-dokploy-staging-package.md#10-staging-acceptance-tests)) | Ports and TLS verified; secrets only in the store; branch protection on | Ready to onboard pilot clients |
| **C.9A** Live Energy pilot | 2–3 consenting sites with real data | Huawei northbound (read-only), parallel run, backfill, interruption test, monthly reports | OA-15, OA-20 | Counsel (agreement); electrical engineer for reconciliation | Huawei northbound per site | + 0–20 | [87 §8](87-live-energy-pilot-package.md#8-acceptance-criteria) P1–P6 | Credentials in the store; per-site consent; S12 passed | Pricing interviews; first letters of intent |
| **C.10** Intelligence pilot | Copilot UI on synthetic data, then consenting sites | Copilot panel, evaluation set, one external provider adapter, prices and budgets entered | OA-16, OA-17 | AI governance lead | Provider account (only with approval) | 25–50 (cap) | Evaluation thresholds met; budgets and emergency switch tested in staging | Data-class policy enforced; no real data to external AI without a DPA | Intelligence as an add-on, priced after the pilot |
| **C.11** Commercial readiness | Paid Energy customers | Pricing, invoicing, payment provider (sandbox → live), terms, support process | OA-18 | Accountant (tax/VAT), counsel | Payment provider merchant account | Provider fees | Invoices correct for a test month; support SLA defined | PCI scope review; payment webhooks verified | First paid contracts |
| **D** Operations and institutional scale | Charging (CitrineOS), fleets, Transition institutional pilot | HIL test with one charger, CSMS staging, Transition pilot under institutional agreement, disclosure methodology | OA-22 | Statistics authority; OCPP engineer | CitrineOS host, charger access | 100–400 | HIL plan passed; institutional sign-off | External penetration test (OA-21) before production | Operations subscriptions; institutional licence |
| **E** Regional platform | Multi-territory production | Territory activation, data residency review, drone and digital-twin stages ([86](86-uav-and-digital-twin-roadmap.md)), partner APIs | Territory approvals, OA-23 | Regional counsel; drone operators | Per territory | Scales with sites | Per-territory acceptance | Annual pen test; incident drills | Regional revenue scenario ([88 §2](88-commercial-guide-and-cost-model.md#2-revenue-scenarios-illustrative-energy-only-monthly)) |

## Dependency graph (C.9.0)

C.9.0 finished the software side of "C.9 Release 1.0": the consolidation PR (#26), the RC version, the release manifest, the image workflow and the owner's guide. What is left for C.9 is **owner actions**, then a deployment. The arrows below are hard dependencies: a step cannot start before the steps that point to it.

```mermaid
flowchart TD
  OA01[OA-01 approve merge of release/1.0] --> TAG[OA-07 tag v1.0.0-rc.1]
  OA06[OA-06/25 branch protection, CODEOWNERS] --> TAG
  TAG --> IMG[OA-24 publish image by digest]
  OA09[OA-09 domain + Cloudflare] --> STG
  OA10[OA-10 server + Dokploy] --> STG
  OA11[OA-11 managed PostgreSQL, TLS CA] --> STG
  OA12[OA-12 object storage] --> STG
  OA13[OA-13 identity provider] --> STG
  IMG --> STG[Staging deployment]
  STG --> ACC[Staging acceptance S1-S12, restore drill]
  OA27[OA-27 incident owner] --> ACC
  OA19[OA-19 e-mail provider] --> ACC
  ACC --> P1[P1 Energy live pilot]
  OA15[OA-15 counsel: pilot agreement] --> P1
  OA20[OA-20 Huawei access + consent] --> P1
  P1 --> P2[P2 Energy reports]
  P1 --> P7[P7 Copilot pilot]
  OA16[OA-16/17/31 AI approval] --> P7
  ACC --> P3[P3 Charging bench]
  PAY[Payment provider sandbox] --> P3
  P3 --> P5[P5 Driver beta]
  NAT[Native builds, Expo v57] --> P5
  ACC --> P4[P4 Fleet]
  ACC --> P6[P6 Transition institution]
  OA22[OA-22 disclosure methodology] --> XR[Cross-product reporting]
  P6 --> XR
  OA21[OA-21 penetration test] --> PROD[Production]
  ACC --> PROD
  OA18[OA-18 prices, billing] --> PAID[First paid customers]
  PROD --> PAID
```

**Critical path to a first live pilot:** OA-01 → tag → image → staging (needs OA-09 to OA-13) → acceptance (needs OA-27) → P1 (needs OA-15 and OA-20). About 8–12 engineer-days sit on this path ([91](91-pilot-packages.md)); the rest is owner and vendor lead time.

**Can run in parallel with the critical path:** native Driver builds; the manual accessibility review (OA-28); the payment provider selection; the AI governance decisions.
