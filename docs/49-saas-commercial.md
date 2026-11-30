# 49 · SaaS commercial structure (no prices, no billing)

**Rule:** Tropos holds **no prices** and runs **no recurring billing**. Commercial terms live in REAP's
agreements. A subscription stores only references to them: `agreement_ref` and `price_ref`. Recurring
billing waits for an approved payment provider and approved commercial terms (docs/21).

| Concept | Implementation |
|---|---|
| Plans | `PLANS` in `packages/shared/src/entitlements.ts`: products, features and billing model (per charger, per vehicle, per site, subscription, transaction fee). `internal` cannot be sold. Catalogue: `GET /v1/plans/catalogue`. |
| Bundles | `subscriptions.bundle`, a list of extra plans. Features are the union. |
| Subscriptions | One current subscription per organisation (`trial`, `active`, `past_due` or `cancelled`). Replacing one cancels the previous and keeps it as history. Changes are made by platform admins only and are audited. |
| Billing periods | Monthly, quarterly, annual or per agreement. Tropos tracks the current period dates only. |
| Trials | 1–90 days. A trial that has ended raises an alert for REAP to convert or cancel. There is **no automatic cut-off**. |
| Enterprise agreements | `agreement_ref` plus `billing_period = agreement`. |
| Per-unit access | Licensed quantities per unit: site, charger, vehicle, asset, user. Creating a site or charger beyond the limit is refused (409 `limit_reached`). No limit means not enforced, which is the behaviour for organisations without a subscription record. |
| Usage | The daily job `saas.usage` writes `usage_snapshots` per tenant: sites, chargers, vehicles, assets, users, sessions and energy kWh. This is evidence for REAP's invoicing, not an invoice. Over-limit usage raises an alert. |
| Suspension | Not a subscription status. Suspending access is the two-person `tenant_suspend` approval (docs/41, platform console). Non-payment therefore never locks a customer out without a second person deciding. |
| Visibility | Organisation: `GET /v1/subscription`. Platform: `GET /v1/platform/subscriptions`. RLS keeps subscriptions per tenant. |

**Remaining before commercial launch (estimates):**
- Usage export per billing period for REAP's invoicing (CSV): about 4 h.
- An enforcement policy for vehicles, assets and users (soft or hard), once REAP decides: about 4 h.
- Admin UI for subscriptions in the platform console: about 8 h.
- Recurring billing, only after provider and terms are approved: 40–80 h.
