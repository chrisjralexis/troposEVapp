# Commercial guide and operating-cost model (C.8.12)

**Everything here is an assumption for planning.** Nothing is a validated result, a price list or an offer.

- No price is hard-coded in the software.
- Automatic subscription billing is not active (entitlements run in `report` mode outside production).
- Exchange-rate assumption: 1 USD = 2.70 XCD (the Eastern Caribbean dollar's fixed peg).

## 1. Assumption register

| ID | Assumption | Status | How it gets validated |
|---|---|---|---|
| A1 | Energy monitoring is sold per site per month | Assumption | Pilot client interviews; willingness to pay |
| A2 | Illustrative list price: USD 40 per site per month (XCD 108), small commercial | Assumption | Pilot pricing test |
| A3 | Larger sites (> 100 kWp): USD 100 per site per month (XCD 270) | Assumption | Same |
| A4 | Operations (fleet and charging) per vehicle or charger per month | Assumption | After payments and CSMS are verified |
| A5 | Transition: institutional licence by agreement | Assumption | Procurement rules of each institution |
| A6 | Gross margin target > 70 % after hosting and support | Assumption | Measured cost per site |

## 2. Revenue scenarios (illustrative, Energy only, monthly)

| Scenario | Sites | Mix (small / large) | USD per month | XCD per month | USD per year |
|---|---|---|---|---|---|
| Pilot | 3 | 3 / 0 | 0 (free pilot) | 0 | 0 |
| Early | 15 | 12 / 3 | 780 | 2,106 | 9,360 |
| Growth | 60 | 45 / 15 | 3,300 | 8,910 | 39,600 |
| Regional | 200 | 150 / 50 | 11,000 | 29,700 | 132,000 |

## 3. Cost model (monthly, illustrative)

| Item | Pilot | Early | Growth | Notes |
|---|---|---|---|---|
| Hosting (app server, managed DB, storage) | 45–180 | 100–250 | 250–600 | [80 §9](80-dokploy-staging-package.md#9-cost-estimate-illustrative-to-verify-before-purchase); production adds a second environment |
| Identity provider | 0–25 | 25–100 | 100–300 | per active user above free tiers |
| E-mail | 0 | 10–20 | 20–50 | provider not chosen |
| Monitoring and errors | 0–30 | 30–60 | 60–150 | |
| AI (§4) | 0 | 5–25 | 25–100 | only if approved |
| Support and operations (staff time) | not costed | not costed | not costed | the largest real cost; to be estimated by REAP |

## 4. AI operating-cost model

Cost per request = input tokens × input price + output tokens × output price, at the version-dated price entered in the console. Anthropic list prices are used below as the reference. They are cached in the vendor's SDK documentation as of 2026-11-03 and **must be re-checked and entered with their source before use**:

| Model (reference) | Input USD / M tokens | Output USD / M tokens |
|---|---|---|
| Claude Haiku 5.5 | 0.10 | 0.50 |
| Claude Sonnet 5.5 | 2.00 | 10.00 |
| Claude Opus 5.5 | 4.00 | 20.00 |

Illustrative Energy Copilot request: about 2,000 input tokens (instructions + evidence) and 400 output tokens.

| Model | Per request | 1,000 requests per month |
|---|---|---|
| Haiku 5.5 | ≈ USD 0.0004 | ≈ USD 0.40 |
| Sonnet 5.5 | ≈ USD 0.008 | ≈ USD 8 |
| Opus 5.5 | ≈ USD 0.016 | ≈ USD 16 |

So the illustrative pilot allowance of **USD 25–50 per month** covers several thousand explanation requests, even on the most capable model. The hard budgets ([83 §5](83-tropos-intelligence.md#5-budget-model)) cap the exposure whatever the usage. Prompt caching of the fixed instructions would lower input costs further; it is not modelled here.

## 5. Billing readiness

- Entitlements and plans exist in code (`packages/shared/src/entitlements.ts`), enforced in production and reported elsewhere.
- Invoicing, tax and payment collection are **not** automated. They need a payment provider ([82](82-api-guide-and-integration-register.md)), accounting advice on VAT in each territory, and the owner's approval of prices (OA-18).
