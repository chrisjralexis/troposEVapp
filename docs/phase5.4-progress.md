# Phase 5.4 · Progress checkpoint

- **Branch:** `feature/tropos-phase5.4-driver-experience`, from Phase 5.3 `8e847c2` (CI green)
- **Resume rule:** work through the list below in order. Each item is committed and pushed when it is verified.
- **Expo docs:** AGENTS.md asks for the v57 docs before Driver work; docs.expo.dev is blocked from this environment. Only APIs already used in the app (and its installed type definitions) were used: `AppState`, `BackHandler`, `expo-camera`, `expo-network`, `expo-file-system`.

| # | Workstream | State |
|---|---|---|
| 1 | Charging lifecycle and financial correctness | **Done** |
| 2 | Onboarding, vehicle management and account security | Next |
| 3 | Map, offline functionality and regional settings | Pending |
| 4 | Interface, navigation and accessibility | Pending |
| 5 | Cross-platform tests and handover | Pending |

## Walkthrough method

`npm run demo`, then an automated walk through the live (API-connected) Driver at 390 × 844: welcome, sign in, Home, Map, Scan, start, Session, stop, Complete, History, Account, Wallet, Garage. Text and screenshots were saved per screen (`docs/screenshots/phase5.4/before-*`). Console errors: 0.

## 1 · Charging lifecycle and financial correctness

### Confirmed defects (all independently reproduced in code or on screen)

| Severity | Where | Defect |
|---|---|---|
| Critical | `AppState.stopSession` | Went to "Complete" after **any** stop attempt: `live.stop().then(() => setScreen('complete'))` ignored the result. A failed or timed-out stop showed a completed, paid session |
| Critical | `useLiveDriver.stop` | Waited about 4 s for completion, then returned `true` even if the session was still `finishing` or `charging` |
| Critical | `CompleteScreen` | "SESSION COMPLETE · PAID" was hard-coded. A completed session whose wallet debit failed (`payment.status = failed`) was shown as paid and "SETTLED" |
| Critical | `useLiveDriver.pollSession` | The first failed poll set an error but kept the interval; there was no backoff or "reconnecting" state. On the web the error banner hid the session |
| Critical | `data/live.pickConnector` | Returned a **site-wide flat index**. At a site with several chargers it can start a different physical connector from the one intended. The Driver never sent `chargerId` |
| High | `useLiveDriver.start` / Core `POST /v1/sessions` | Each tap made a new idempotency key, so a double tap or a retry after a timeout could open two sessions. The server had no "one active session per driver" rule |
| High | Core `POST /v1/sessions/:id/stop` | A second stop on a `finishing` session returned 409, which the app showed as an error |
| High | `recover()` | Ignored `interrupted` sessions. A timed-out start was reported as a failure even when the session had been opened |
| High | `ScanScreen` (live) | Showed the **selected** station's tariff, not the scanned charger's. No vehicle-compatibility check before starting |
| High | `CompleteScreen`, `ReceiptSheet` | "VAT 15%" and "Idle fee 0.00" hard-coded. "View receipt" built a receipt with `GND-GA-01`, "REAP Charge · Grand Anse", "Kona Electric" and "12 Sep 2026" |
| High | `SessionScreen` (live) | Header "REAP Charge · Grand Anse" and "CCS2 · Kona Electric" hard-coded. States `suspended`, `finishing` and `interrupted` had no presentation |
| High | `AppState.money` | Converted to USD at a fixed 2.7 rate ("Display currency" toggle). There is no verified exchange-rate source |
| High | `DeclinedSheet` (live) | "Your bank declined … Visa ···· 4417 … reserved for 4 minutes": sample card and an invented hold. The real reason (wallet floor, currency mismatch) was not shown |
| Medium | `SessionScreen` | The "Support" button did nothing. There was no way back to Home while charging, and no indication that leaving the screen does not stop charging |
| Medium | Session screen ring | Showed "—" with an empty ring when the battery level is not reported |
| Medium | Top-up | No protection against duplicate submission; the sample "Visa ···· 4417" was shown in live mode |
| Medium | CO₂ line | Used the design Kona's efficiency for any vehicle |

### Corrections

**Core API (minimal contract changes, documented in `docs/api/openapi.yaml`)**
- `GET/POST /v1/sessions…` now return the session's own context: `siteName`, `chargerOcppId`, `connectorStandard`, `connectorPowerKw`, `vehicleLabel`, `territory`, `timeZone`, `tariff` (the version priced for this session, with currency and tax rate), `paymentMethod`, `paymentStatus`, `receiptNumber`, `stopRequestedAt`. No new privileged path: the existing `db.sys` call in `respond()` was extended; the caller has already passed the RLS-scoped load.
- `POST /v1/sessions`:
  - refuses a second active session for the same driver (409 `active_session`, with the existing session's id);
  - accepts `expectedTariffVersionId` and refuses with 409 `tariff_changed` when the price changed after the driver saw it.
- `POST /v1/sessions/:id/stop` is idempotent: a repeated stop, or a stop of a finishing or finished session, returns the session as it is now.
- `GET /v1/chargers/resolve` returns the scanned site's tariff in force. A charger without a tariff is not startable. Its two queries share one existing privileged call.
- `GET /v1/sites` adds `tariff`, `territory`, `timeZone` and each charger's `lifecycle`.
- Connector status is **not** pre-checked at start: the charger stays the authority, and its refusal is recorded as a failed session (existing behaviour and tests).

**Driver**
- New pure module `state/chargingFlow.ts`:
  - phase from server state only: authorising, connecting, charging, suspended, stopping, finalising, interrupted, completed, failed;
  - settlement separate from completion: settled, fleet account, payment failed, pending, not charged;
  - start problems (unconfirmed after timeout, insufficient balance, currency mismatch, active session, tariff changed) and stop problems;
  - currency label without conversion; tax label from the tariff's rate.
- `useLiveDriver` rewritten around it:
  - polling survives errors (backoff to 15 s, "Reconnecting" with the last update time and "Retry now");
  - re-reads the session when the app returns to the foreground;
  - start, stop and top-up are guarded against duplicate submission, and a retried start or top-up reuses its idempotency key;
  - a timed-out start looks for the session before reporting anything;
  - `active_session` reopens the existing session;
  - sign-out clears every account value, stops polling and discards in-flight responses (account epoch).
- Navigation: Complete opens only when Tropos reports the session ended, and only from the Session screen. The Session screen has "‹ Home – charging continues if you leave this screen". Home and the Charge tab reopen an open session. A recovered session opens once the driver is past sign-in.
- Session (live):
  - every value comes from the session;
  - with no battery level, the ring shows kWh delivered and says so;
  - cost is labelled "Estimated" (from the session tariff);
  - cards for paused, finalising, interrupted, reconnecting and "stop not confirmed";
  - the stop button becomes "Stopping…" or "Finalising…" and is disabled.
- Complete (live): headline from the settlement ("PAID" only when captured). Tariff, session fee, idle fee, tax label and total come from the priced session, in its currency. An unpaid session shows "UNPAID" with "Top up wallet" and "Report issue". The receipt is built from the session.
- Scan (live): shows the scanned station and its own tariff (and idle fee), warns when it differs from the selected station, checks the vehicle connector, and blocks planned, unpriced or unavailable connectors with the reason.
- Payment-refusal sheet (live): the API's reason (wallet minimum in the wallet currency, or currency mismatch) and "Top up wallet". No card and no hold.
- Wallet, top-up, history and receipts: wallet or transaction currency; "Sandbox card (simulated)"; payment status per history row. The fixed-rate USD conversion was removed. Account explains that Tropos does not convert currencies.
- CO₂ estimate uses the session vehicle's own efficiency; with no vehicle, no estimate.
- The offline charger copy keeps only public stations and is deleted at sign-out (it could contain restricted sites).

### Tests

- **Core** `charging.test.ts`, 5 new tests:
  - one active session per driver;
  - session context;
  - idempotent stop (wallet debited once);
  - tariff changed;
  - resolve returns that charger's tariff.

  One test changed actor: "refuses a second session on an occupied connector" now uses a second driver. The same driver is now refused earlier by the new rule, which has its own test. Its assertions are unchanged.
- **Driver unit** `charging-flow.test.ts` (16; Driver total 39). `data.test.ts`: the connector-pick assertion now expects `{chargerId, connectorNo}` instead of a flat index (contract change; the same connector is chosen).
- **Browser** `tests/e2e/driver-charging.spec.ts` (11):
  - timed-out stop;
  - session stuck finalising;
  - completed but unpaid;
  - scan at a different station;
  - incompatible connector;
  - insufficient balance;
  - duplicate taps;
  - recovery after reload, then Home and reopen;
  - sign-out and public-only cache;
  - another currency (BBD, no conversion);
  - 320 × 568 reachability.
- The existing Driver browser tests (11) pass unchanged.
- **Results at this checkpoint:**
  - `npm run check`: pass (Core 322, shared 23, API client 4, Driver 39);
  - full Playwright suite 61/61;
  - Core charging, driver, interop, workflow and privileged-path tests on PostgreSQL 16 with RLS: 54/54.
