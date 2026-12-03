# 11 · Technical debt and outstanding development

Each item names the risk, a suggested approach and an estimate in human-engineer hours (indicative, ±40 %). The **product** backlog by stage, with costs, is in [docs/65](../65-phase6-roadmap.md); feature readiness with evidence is in [docs/63](../63-feature-readiness.md).

## 11.1 · Code structure

| Item | Risk | Approach | Hours |
|---|---|---|---|
| `apps/operations/src/OpsApp.tsx` (about 1,470 lines): one class component that holds role switching, live loading, toasts, exports, provenance and the design-template bindings | Changes collide; a regression in one screen's bindings is easy to miss | Continue the Phase 5.3–6.3 pattern:<ul><li>move each connected view's mapping from `live.ts` `applyLive` into `model/<view>.ts` with unit tests;</li><li>then move CSV export and provenance into `model/`;</li><li>keep `Template.tsx` (the design port) unchanged.</li></ul>Add a view-model test **before** moving each piece. Never split it mechanically | 24–40 |
| `apps/driver/src/state/AppState.tsx` (about 1,100 lines): one context for every screen, with both demo and live paths | Re-render cost; demo and live logic interleaved | Split into contexts per domain (session, wallet, garage, account), each with the same demo/live interface. `liveMapping.ts` already holds the pure mapping | 24–40 |
| `services/core-api/src/modules/transition.ts` (about 870 lines) | Large but cohesive; handlers repeat jurisdiction checks | Split by area (analytics, governance, submissions, reports) into files under `modules/transition/`. The data access is already in `services/transition-data.ts` | 8–12 |
| `apps/transition/src/TransitionApp.tsx` (about 680 lines) | Sections in one file | One file per section; `state.ts` and `analytics.tsx` are already separate | 6–10 |
| Operations design samples (`Template.tsx` defaults) contain two sample fleets that are not reconciled (van numbers and EV-001…) | Confusing in demo mode only; live mode never shows samples (Phase 6.3) | Reconcile the samples when the fleet screens are next touched | 2–4 |

## 11.2 · Behaviour and data

| Item | Risk | Approach | Hours |
|---|---|---|---|
| Display time zone fixed to Grenada in the Operations and Driver clients (proposal P-2) | Wrong local times for a tenant in another zone | `timeZone` per membership in `/v1/me`; format with the selected organisation's zone or the site's zone; tests with a UTC−5 territory. **Do before a second territory goes live** | 6–10 |
| Wallet top-up reconciliation has no permitted role on `ten_public` (proposal P-1, R-49) | No one can resolve a top-up with an unknown outcome | REAP decision, then a scoped finance role or a support grant, with a test | 4–8 |
| The reconciliation provider lookup is a simulation | Cases cannot be resolved against real settlement data | Implement `lookup` for the chosen provider (§8.3) | with the provider integration |
| Transition small-count suppression and translations | Needed if institutions ask for sub-national or bilingual output | After the workshop (docs/71) | 16–40 |
| Payments, CSMS, vendor and telematics integrations | All simulated or contract-tested only | [08-integrations.md §8.2](08-integrations.md) | see docs/65 |

## 11.3 · Tooling and documentation

| Item | Risk | Approach | Hours |
|---|---|---|---|
| Mermaid diagrams are not validated in CI | A syntax error shows as a broken diagram on GitHub | Optional CI step that renders `docs/handbook/03-diagrams.md` with `mermaid` in Chromium (Phase 6.3 validated all 11 manually) | 2–3 |
| OpenAPI has summaries and parameters, but few request and response schemas | Client generation gives untyped bodies | Add schemas from the zod definitions (for example `zod-to-openapi`) area by area; the contract test already enforces paths | 16–30 |
| 3 moderate advisories in Expo build tooling (`minimatch` via `@expo/fingerprint`) | Build-time only | Re-check on each Expo 57 patch (docs/66 §4) | — |
| Historical documents (`docs/01–30`, phase reports) restate facts that are now out of date | A reader may follow an old instruction | Marked *Historical* in [docs/README.md](../README.md); the handbook is authoritative. Delete nothing (audit trail) | — |

## 11.4 · Outstanding development requirements (summary)

What is still needed before each stage. Detail and costs are in docs/65; decisions are in [13-launch-prerequisites.md](13-launch-prerequisites.md).

1. **Energy pilot (first production use):**
   - a provider account and the managed services (§9.1);
   - the backup drill on that provider;
   - the identity-provider tenant;
   - pilot clients with data agreements;
   - CSV onboarding (ready).
   - Huawei only after commissioning and the parallel validation.
2. **Operations pilot:**
   - a payment provider integration and reconciliation lookup;
   - the top-up role (P-1);
   - CitrineOS staging with the HIL bench.
3. **Driver closed beta:**
   - app-store accounts and EAS builds;
   - a licensed map and routing provider;
   - push notifications;
   - the payment provider;
   - real chargers through the CSMS.
4. **Transition Grenada pilot:**
   - the workshop and data agreements;
   - definitions approved by the institutions;
   - a hosting decision for government data;
   - small-count suppression and translations if requested.
