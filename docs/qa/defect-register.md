# Defect register (Phase 6.6 onwards)

**Severity scale:**
- **P0:** security, financial integrity, data exposure or destructive corruption.
- **P1:** broken critical workflows, misleading live data, crashes.
- **P2:** usability, accessibility, consistency, non-critical function.
- **P3:** minor visual or documentation issues.

**Status:** Open · Fixed (with the regression test named) · Accepted (with the reason).

**Recording a new defect:** add a row with:
1. reproduction steps;
2. expected and actual behaviour;
3. root cause;
4. the fix commit and the test.

| ID | Sev | Area | Defect | Reproduction | Expected / actual | Root cause | Fix · test | Status |
|---|---|---|---|---|---|---|---|---|
| D66-01 | P1 | Core / Driver | A payment held as `needs_review` (a capture reported after failure) showed **"failed"** on the session, session list, support case and Driver completion screen | Card session; resolve its case "not captured"; send a signed `payment.captured` webhook; GET `/v1/sessions/{id}` | Expected `under_review`; actual `failed` | Views read `payments.status`; the dispute state lived only in `payment_webhooks`, which the application role cannot read | Migration 0036 `payments.under_review_since`; `effectivePaymentStatusSql` in every view · `recon-cases` "Phase 6.6" | Fixed |
| D66-02 | P1 | Core | **A receipt was issued for an unconfirmed, failed or disputed payment**: the receipt endpoint checked only that the session was completed and priced | Card session whose capture outcome is unknown; GET `/v1/sessions/{id}/receipt` | Expected 409; actual 200 with a receipt | No payment-status check on the receipt | Receipt requires a receipt number (allocated only at capture) and no review · `recon-cases` "no receipt" | Fixed |
| D66-03 | P1 | Driver | Under review, the completion screen offered **"Top up wallet"**, implying a second payment, and said "the payment was not taken" | As D66-01, Driver completion screen | Expected: under-review explanation, no top-up; actual: the "unpaid" path | No `under_review` settlement; Top up keyed on the warning tone | `under_review` settlement; `suggestTopup`; `receiptAvailable` gates the receipt download · `charging-flow.test` | Fixed |
| D66-04 | P2 | Core | The exception-case rule compared the late event's time with the last resolution (strictly later), so it failed when both had the same instant | Late webhook in the same clock tick as the resolution | Expected: exception case can open; actual: 409 | Timestamp comparison | The payment flag (0036) is the single source of truth · `recon-cases` | Fixed |
| D66-05 | P1 | Operations | After a refund, tariff publish or reply, the follow-up reload was **quiet**: the role stayed "live", so the Phase 6.5 pause of money, charger and price actions **never applied** while the post-action data was loading | Refund a dispute; while the reload is in flight, refund again | Expected: "Updating…" and actions paused; actual: no notice, actions enabled (the server's decision claim still prevents a double refund) | `reload` called `loadRole(role, true)` | Post-action reload is non-quiet; only the 20-second poll is quiet · e2e "Phase 6.6: after a money action…" (failed before) | Fixed |
| D66-06 | P0 | Core (financial integrity) | The provider lookup took the **first** matching record. Other records that disagreed (for example one captured, one declined) were discarded, so a second person could settle "captured" on conflicting provider evidence | Stub the lookup to return a captured and a declined record for the payment's two references; run lookup, then resolve `capture_confirmed` | Expected: conflict, no resolution; actual: evidence "captured", resolution allowed | `found.find(f => f.found)` | Disagreeing records give `conflict: true`, evidence "unknown", a discrepancy, and every record retained · `recon-cases` "several records" (+ no false conflict when they agree) | Fixed |
| D66-07 | P0 | Operations (security) | **CSV formula injection**: Operations exports wrote user-typed text (issue descriptions, names, subjects) unescaped, so `=HYPERLINK(…)` or `+cmd…` would run in a spreadsheet | Support case whose description starts with `=`; Operations → Support inbox → Export CSV | Expected: text; actual: formula | The client-side `download()` escaped only commas and quotes | Shared `csvCell` (`packages/shared/src/csv.ts`) · shared `csv.test.ts`; e2e "Phase 6.6: exported CSV never runs a formula" | Fixed |
| D66-08 | P1 | Core (security) | Host-statement CSV (`reports.ts`) **quoted** cells starting with `= + - @` but did not neutralise them; quoting does not stop a spreadsheet formula | Site name starting with `=`; host statement CSV | Expected: apostrophe prefix; actual: quoted formula | Inconsistent copies of the escaper | All five Core escapers replaced by `csvCell` · shared `csv.test.ts` | Fixed |
| D66-09 | P2 | Operations | On 10 connected screens, **Export CSV was enabled but only replied "not available"** when pressed | Operations admin → Approvals → Export CSV | Expected: disabled with the reason; actual: a dead-end button | No availability flag | Grid now exports its measured hourly profile; other screens show the button disabled with an accessible reason · e2e (updated Phase 6.5 test) | Fixed |

