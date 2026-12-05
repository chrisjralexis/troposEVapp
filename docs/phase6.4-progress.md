# Phase 6.4 progress: reliability, maintainability, public-repository hardening and release-candidate preparation

| | |
|---|---|
| **Branch** | `feature/tropos-phase6.4-release-hardening`, from `79629ad` (verified Phase 6.3 head; CI run #183 green) |
| **Draft PR** | to be opened against `feature/tropos-phase6.3-handover` |
| **Resuming** | start from the first workstream below that is not **Done**; each ends with a commit |

## Verified baseline (5 Dec 2026)

| Item | State |
|---|---|
| Branch head | `feature/tropos-phase6.3-handover` = `79629ade6728eede886af45f241c987c29e3f256`; no newer work on any branch |
| Pull requests | #1–#14 open, in draft, in a linear stack; 124 commits ahead of `main` |
| History | 126 commits reachable from all refs. One branch, `tropos-operations-handoff` (original Operations handoff), is outside the stack and was included in the history scan |
| Tests and schema | 470 PostgreSQL API tests, 92 browser tests, 88 tables, 220 API operations (Phase 6.3 report) |

## Workstreams (in priority order)

| # | Workstream | Status | Checkpoint |
|---|---|---|---|
| A | Public repository security and IP | **Done** | WS-A commit |
| B | Operations data reliability | **Done** | WS-B commit |
| I | Flaky Driver finalisation test, regression stability | **Done** | WS-I commit |
| C | Financial integrity | **Done** | WS-C commit |
| D, E, F, G, H | Time zones, maintainability, Transition, OpenAPI, Experience Centre | | |
| J | Release documentation, verification suite, report, PR | | |

## A. Public repository security and IP: done

**Scanner** (`scripts/check-secrets.mjs`, rewritten):
- **Coverage:** every tracked text file, including design references (previously skipped). It runs credential rules (private keys, AWS, Google, Stripe, GitHub, Slack, npm, Expo, JWT, database URLs, secret assignments) and personal-data rules (e-mail addresses on real domains, Caribbean telephone numbers on real exchanges).
- **Skips:** each skipped file is reported with its reason (binaries, the generated lockfile, the vendored Leaflet bundle; `--verbose` lists them). Files over 5 MB are reported, not silently ignored.
- **No values in output:** findings are printed as path:line, rule and a fingerprint, so public CI logs cannot leak them.
- **Narrow, documented exceptions:** `docs/security/scan-allowlist.json` names one path and one rule each; there are 3 fixtures.
- **History mode:** `npm run check:secrets:history` scans every line added in every commit reachable from any ref. Accepted historical findings are listed by fingerprint only. Procedure: `docs/security/history-scan.md`.
- **Tests:** `scripts/tests/check-secrets.test.mjs` plants a credential and contact details in a throwaway repository, checks that they fail the scan and are never printed, and checks that reserved domains pass. It runs in `npm run check` and in CI.

**Findings:**
- **Credentials:** no real credential anywhere in the 126 commits. The only credential-shaped string is a fabricated test token.
- **Personal data:**
  - two telephone numbers on real exchanges in the design prototypes are replaced with fictitious ones;
  - the invented contacts on real domains were replaced in Phase 6.3;
  - both remain in history, and a rewrite needs REAP approval (D-11).
- **Details:** given to the owner privately, not in this repository.

**CI hardening** (`.github/workflows/ci.yml`):
- every third-party action is pinned to a full commit SHA (the same code as the `v4` tags);
- `persist-credentials: false` on every checkout;
- the existing read-only token and the absence of secrets are documented, so pull requests from forks have nothing to steal;
- the scanner tests run in CI.

**Settings:**
- This session cannot read branch protection, secret scanning, code scanning or Actions settings (403).
- Dependabot alerts were confirmed **disabled**, and no rulesets exist.
- An owner checklist is in `docs/security/history-scan.md`.

**Policy and IP:**
- `SECURITY.md` asks for private reporting through GitHub's private vulnerability reporting. REAP must enable it; no e-mail address is invented.
- The README states that the repository is public but **not open source** (`UNLICENSED`); the wording is for REAP to confirm, and no licence was added.
- Licence inventory: 529 production packages, none flagged; 8 declare no licence in their metadata (check before distribution).

## B. Operations data reliability: done

**Defects confirmed in the code and fixed:**

1. **`settle()` turned failed requests into empty lists.** A failed payments, support-case, dispute, tariff or invitation request read as "none" or zero.
   - Now `track()` (`model/datasets.ts`) records availability per dataset and leaves failures `null`.
   - The data notice names what is missing.
   - Revenue, refunds and the failed-payment count show "—" when their inputs are unavailable.
2. **A failed refresh kept the role "live".**
   - The status is now `stale`, shown with the last-updated time, and money, charger and price actions are paused.
   - A 401 or 403 sets `unauthorised` and clears the role's data ("Your access has ended").
3. **Design samples leaked into live mode whenever a list was empty or unavailable.** The guards had no `else`, so the design's sample data stayed on screen. Affected: disputes, support inbox, tariffs, audit log, energy flow, fleet schedule, depots, data-access matrix, driver privacy notice and grid report. Each now clears the samples (`blank()`) and explains why.
4. **Hard-coded identifiers in connected paths.**
   - The tariff screen used a fixed operator (`ten_reap`) and site (`reap-grand-anse`); it now uses the organisation in scope and the person's choice.
   - The Energy view loaded a fixed demonstration site (`esite_coral_resort`) and showed a fixed site name; it now loads the organisation's own energy sites, with a selector.

**Tests:**
- unit: `tests/datasets.test.ts` (5), `tests/live-state.test.ts` (3, including stale, unauthorised and failure states);
- browser (`operations.spec.ts`, Phase 6.4): partial outage, expired access, slow response, Energy site;
- the existing tariff test now picks its site explicitly;
- Operations suite: 29/29.

## I. Flaky Driver finalisation test: done

**Root cause.** Several tests intercept the Driver's session polling and, inside the handler, fetch the real response (`route.fetch()` then `res.json()`).
- The app keeps polling. The `afterEach` hook ended open sessions, and Playwright then closed the page, while such a handler could still be waiting.
- That handler then threw "response has been disposed". Whether it happened depended on poll timing, so it showed up in CI and not locally.

**Fix: teardown order, not timing.** Every affected spec removes its interceptors first, ignoring handlers still in flight (`page.unrouteAll({ behavior: 'ignoreErrors' })`), before ending sessions. This covers `driver-charging`, `driver-discovery` and `transition`. No waits or sleeps were added.

**Flaky tests now fail CI.** CI keeps one retry so that flakiness is detected, and `failOnFlakyTests` fails the run when a test passes only on retry (`playwright.config.ts`).

**Evidence.**
- The finalisation test passed 30/30 single-worker before the change; the race did not reproduce locally.
- After the change: the finalisation and unpaid-completion tests passed 30/30 repeated runs, and the three affected specs passed 29/29.
- A 4-worker repeat run produced unrelated failures from parallel sessions on one shared synthetic account. The suite runs with one worker by design (`workers: 1`).

## C. Financial integrity: done

The reconciliation and webhook paths were reviewed against every scenario in the brief:

| Scenario | Result |
|---|---|
| Incorrect provider reference | Discrepancy; blocks resolution (6.3) |
| Conflicting evidence | Blocks resolution until escalation (6.3) |
| Currency or amount mismatch | Discrepancy (6.2); webhooks hold `amount_mismatch` |
| Duplicate provider events | Webhooks de-duplicated by event id; a different event for an already-applied capture changes nothing |
| **Delayed callback after a decision** | **Defect, fixed (below)** |
| Ambiguous capture or refund outcome | Unknown outcomes stay `authorised` and go to reconciliation; refund failures are alerted; nothing is retried automatically |
| Concurrent decisions | Case and payment rows are locked; **new test:** two permitted people racing, exactly one applies (PostgreSQL, real concurrency) |
| State changes between investigation and approval | **New test:** a capture that arrives after the evidence makes the later "not captured" approval fail with 409, so nothing is overwritten |

**Defect fixed.** A signed `payment.captured` arriving for a payment Tropos had recorded as failed or declined was ignored as `already_applied`. This happens, for example, after a case resolved "not captured", and it is the direction in which the provider may hold the customer's money. Now:
- the payment is **not** applied automatically;
- the event returns `needs_review` and raises an alert;
- it is audited, and recorded as a discrepancy on the payment's reconciliation case.

The earlier test that asserted `already_applied` for this case now asserts `needs_review`. It still asserts that nothing is credited.

**P-1 and R-49: least-privilege reconciliation.** Implemented and tested, but **granted to nobody**:
- a new permission `payments.reconcile` and role `finance_reconciler`, which holds only that permission;
- reconciliation cases and the daily reconciliation now require `payments.reconcile` (charge operators keep it);
- refunds still require `payments.refund`.

The test grants the role on `ten_public` to two synthetic people. They reconcile a wallet top-up with second-person approval, and they cannot:
- refund, read sessions, users or vehicles;
- reach another organisation's payments.

The seed grants it to no one. Who holds it is REAP's decision (D-5). The matrix is regenerated in docs/57.

Real payment processing stays disabled (sandbox provider only).
