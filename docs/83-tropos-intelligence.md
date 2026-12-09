# Tropos Intelligence architecture and AI financial controls (C.8.6–C.8.7)

Tropos Intelligence is a shared capability inside Core. It explains results that Tropos has **already calculated deterministically**. It never computes authoritative figures and never acts. External AI is **off**: `AI_PROVIDER` is `off` by default and production refuses `mock`. No external provider adapter exists in this phase.

## 1. Review of existing deterministic analytics

| Area | Functions (`packages/shared/src/domain`, `services/core-api`) | Role for AI |
|---|---|---|
| Energy KPIs | `computePerformance`, `performanceRatio`, `specificYield`, `availability`, `expectedGenerationKwh`, `underperformance` (IEC 61724-1 methods, provenance per KPI) | Evidence; never recomputed by a model |
| Recommendations | `deriveRecommendations` (advisory, with data, assumptions and limitations) | Evidence |
| Transition | indicators, 12-month coverage, NDC progress, comparability | Future evidence (institutional AI stays off) |
| Disclosure | `decideRelease` | Never exposed to AI; suppressed values never become evidence |

## 2. Request path

```mermaid
sequenceDiagram
  participant F as Feature (e.g. Energy Copilot)
  participant G as Gateway (services/intelligence.ts)
  participant DB as PostgreSQL
  participant P as Provider (mock)
  F->>F: authorise caller, gather evidence with existing read paths
  F->>G: ask(feature, tenant, dataClass, question, evidence)
  G->>G: policy: AI_PROVIDER, feature registered, external provider vs data class
  G->>DB: BEGIN; emergency switch; lock budgets FOR UPDATE; price; rate; reserve worst case; alerts; COMMIT
  G->>P: complete(system, redacted prompt, output cap) with timeout
  P-->>G: text, token counts
  G->>G: parse JSON, schema check, evidence refs must be given refs
  G->>DB: settle actual cost (or release / unknown) + audit (metadata only)
  G-->>F: ok + answer, or unavailable/failed + reason
```

## 3. Provider independence

`AiProvider` is `{ name, model, external, complete() }`. Adapters for Anthropic (the reference design), OpenAI, Gemini, private or Tropos-hosted models implement the same interface. Each needs:

- a versioned price row;
- an `external` flag (external providers accept only `synthetic` or `public` data);
- a timeout;
- token reporting;
- `AiProviderError` for definite refusals. Anything else is treated as ambiguous and counted.

Model choice is a deployment setting recorded on every usage row (`provider`, `model`, `price_id`), so each answer can be traced to a model version and price.

## 4. Controls built in this phase

| Control | Implementation | Evidence (test) |
|---|---|---|
| Off by default; core works without AI | `AI_PROVIDER=off`; the copilot returns its evidence with `ai_off` | `c8-intelligence` "with AI off" |
| Production refuses the mock; external providers not configurable | `loadConfig` | "production refuses the mock provider" |
| Entitlements | An organisation budget row per product is required | "without budgets nobody is entitled" |
| Platform-admin-only controls | `requirePlatform` on every `/v1/platform/ai*` route | "only platform administrators" (org admin, member, anonymous refused) |
| Cross-tenant isolation | The copilot uses the existing site authorisation | "cross-tenant" |
| Versioned pricing, fail closed | `ai_prices` (append-only; duplicates 409); no price → `no_price` | "versioned prices", "no recorded price" |
| Concurrency-safe reservation | Budget rows locked FOR UPDATE; worst-case reserve | "concurrent requests cannot overspend" (PostgreSQL and PGlite) |
| Hard limits and alerts | Refuse if used + reserve > limit; 50/80/100 % alerts once per month | "budget exhaustion is a hard limit" |
| Ambiguous outcomes | Timeout → `unknown` (still counted, never retried); definite error → released | "mock failures" |
| Output validation | JSON + schema + cited refs ⊆ given refs | "mock failures" (invalid JSON, invented refs) |
| Redaction | Addresses, phone numbers, links and long tokens removed before dispatch | "inputs are redacted" |
| Data class | External provider + customer data → refused before reservation | "an external provider is refused customer data" |
| Emergency shutoff | `ai_controls`; audited and alerted; a missing row fails closed | "the emergency switch" |
| Rate limit, idempotency, cache | Per organisation per minute; idempotency key; 10-minute in-process cache (no storage) | "rate limits per organisation…" |
| Metering without content | `ai_usage` and audit hold metadata only | "metadata only" assertions |

Platform console: **Operations → Health → Tropos Intelligence**. It shows budgets with month-to-date use, the emergency switch, a synthetic self-test and usage.

## 5. Budget model

- **Scopes:** platform (all AI), product (energy, operations, driver, transition, platform), and organisation × product. All applicable limits must hold.
- **Units:** USD micros. Prices are USD per million tokens, so tokens × price gives micro-USD exactly.
- **Illustrative pilot allowance:** USD 25–50 per month at platform level. This is an example for planning, **not approval to spend** (OA-16).
- **Not yet built (C.9):** per-user limits, scheduled monthly reports, budget forecasting, provider-side spend caps, and a background job that resolves long-`reserved` rows after a crash. Today they stay counted, which is the conservative choice.
