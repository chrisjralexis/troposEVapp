# 15 · Tropos Driver: API completion and state structure

Status as of 30 Nov 2026, branch `feature/tropos-ecosystem-beta-readiness`.

## Modes

- **Demo** (no `EXPO_PUBLIC_TROPOS_API_URL`): the design's bundled fixtures, labelled DEMO DATA.
  This is unchanged, and it's what design reviews and the store-preview builds use.
- **Live sandbox** (`EXPO_PUBLIC_TROPOS_API_URL` set): every journey below reads and writes Tropos Core,
  labelled SANDBOX. Chargers and payments are simulated.

## State structure (refactor)

The single provider (`src/state/AppState.tsx`, 1,132 lines) has been split up. Screens still use
`useApp()`, so none of them changed in structure.

| File | Responsibility |
|---|---|
| `src/state/useLiveDriver.ts` | Live domain: sandbox sign-in, registry refresh, vehicles and fleet assignment, wallet and ledger, top-ups, history with receipts, the charging journey (start, poll, stop, wait for pricing and receipt), and issue reports and refund requests |
| `src/state/useStationFilters.ts` | Station finder: search, filters, selection, directions target, favourites |
| `src/state/useDemoCharging.ts` | The design's demo charging ticker and the interrupted scenario |
| `src/data/demo.ts` | Demo fixtures, moved out of the provider |
| `src/state/AppState.tsx` (850 lines) | Composes the hooks, derives the display values (money, VAT split, provenance labels) and handles navigation |

## Live journeys (end to end)

1. Sign in (sandbox account; OIDC replaces this before beta. See ADR-0005)
2. Find a charger. The registry comes from Core, and unknown status is never shown as available.
3. Check the price. The tariff version in force at the selected site is shown, so a version published
   in Operations appears here (Operations e2e checks the API side).
4. Start charging on a compatible free connector for the active vehicle (its inlet, not hard-coded).
5. Authorising and connecting phases.
6. Charging. Battery level shows "BATTERY LEVEL NOT REPORTED" unless the car reports it.
7. Stop.
8. Priced receipt: the tariff version, integer minor units, net + VAT = total, and the receipt
   number `R-<TENANT>-<YEAR>-<6 digits>`.
9. History of completed and failed sessions, with receipts.
10. Report an issue. Billing reasons become a refund request against the session's payment, and
    other reasons become a support case routed to the site operator, who sees the meter evidence.
11. Wallet: the balance and ledger, and top-ups through the sandbox provider. No card fee is shown in
    the sandbox, because none is charged.

Vehicles in live mode come from `GET /v1/vehicles`. The telematics link is LIVE or DATA STALE (from
the reading's age), NO RECENT DATA, or ADDED MANUALLY. A fleet vehicle shows the departure time and
required charge that the fleet manager set in Operations.

## Tests

- Unit (`apps/driver/test`, 8 tests): registry derivation, API site mapping, history mapping
  (receipt number, unknown energy shown as "—", no invented cost) and issue routing.
- e2e (`tests/e2e/driver.spec.ts`, 5 tests): demo labelling; demo receipt reconciles; live charging
  through the API; a live refund request reaches the operator's disputes queue with evidence; a live
  top-up changes the Core wallet balance by exactly the amount.

## Not done / limitations

- The Expo SDK 57 documentation (docs.expo.dev) could not be reached from the build environment. No
  new Expo APIs were introduced. The changes are React state and `fetch` only.
- Native iOS and Android builds were **not** run. Only the web export was built and tested.
- Notifications, rewards, home charging and connected-services screens are still design samples in
  both modes.
- Consent grant and revoke are available in the API and client (`grantConsent`, `revokeConsent`).
  The Consent screen is not yet wired to them.
