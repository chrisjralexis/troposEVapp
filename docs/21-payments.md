# 21 · Payments — provider-neutral design

**Status:** simulator only. Live payments are **disabled**; no real card data is processed anywhere in
Tropos. A provider can be connected only after REAP selects one, a merchant agreement exists, and the
controlled integration-testing plan (docs/06-integrations.md) is approved.

## Contract (`services/core-api/src/integrations/payments/types.ts`)

| Capability | Method / route | Rule |
|---|---|---|
| Hosted checkout | `createCheckout()` → `POST /v1/wallet/topups/checkout` | Card details are entered on the provider's page or hosted fields. Tropos stores only provider references (PCI DSS SAQ-A scope, to be confirmed by a QSA). |
| Capture | `capture()` (session payments), signed `payment.captured` webhook (checkout) | Idempotent on `reference`. A wallet is credited **only** after a verified capture webhook. |
| Signed webhooks | `verifyWebhook()` → `POST /v1/payments/webhooks/:provider` | HMAC-SHA256 of `"<t>.<body>"` with `PAYMENT_WEBHOOK_SECRET`; timing-safe compare; 300 s replay window; payload schema-checked before use. Unauthenticated by design: the signature is the only trust. |
| De-duplication | `payment_webhooks UNIQUE (provider, event_id)` | Duplicate deliveries return `duplicate`; a second event for an already-final payment returns `already_applied`. |
| Failed payments | `payment.failed` | Pending payment → `failed`, nothing credited, payer notified. A failure reported for an already-captured payment is a reversal: held for manual review with an alert. |
| Amount integrity | — | A webhook whose amount or currency differs from the payment is not applied; an alert is raised. |
| Refunds | `refund()` via the payment outbox (`payment_operations`) | Decided in a transaction, executed after commit, retried idempotently (max 5). `refund.processed` / `refund.failed` webhooks reconcile asynchronous providers. |
| Reconciliation | `settlement(day)` → job `payments.reconcile` (daily) and `GET /v1/payments/reconciliation?date=&tenantId=` | Reports matched, missing at provider, missing in Tropos, amount and refund mismatches. Unbalanced days raise an alert. |
| Currency & tax | `tariff_versions.tax_rate`, `currency` | Prices are VAT-inclusive; VAT is split out per session (Grenada 15% in fixtures). Rate is configurable per tariff version; tax treatment must be confirmed by REAP's accountant. Receipts are labelled **not a tax invoice** until fiscal requirements are confirmed. |

Payment, refund, ledger and webhook rows are protected from deletion by database triggers.

## Simulator

`pay.sandbox`: amounts ending in 13 cents decline; checkout completes via
`POST /v1/payments/sandbox/complete`, which signs and verifies a webhook exactly like a provider
(refused in production). Tests: `services/core-api/test/payments.test.ts` (signature, replay, tamper,
duplicate, failure, mismatch, reconciliation drift, cross-tenant).

## Candidate providers (all **to verify** — nothing below is confirmed)

| Provider | Fit | To confirm with the provider |
|---|---|---|
| WiPay (Caribbean) | Regional, XCD focus | Grenada merchant onboarding, hosted page, webhook signing, refund API, settlement report |
| PowerTranz / First Atlantic Commerce | Gateway used by Caribbean banks | Acquiring bank, tokenisation, 3-D Secure, refund and reporting APIs |
| Local acquiring bank gateway | Local settlement | API availability at all |
| Global PSPs | Mature APIs | Grenada availability (sources conflict), XCD settlement |

Adapter work per provider: implement the five methods, map its signature scheme in `verifyWebhook`,
and add a contract test using its official sandbox.
