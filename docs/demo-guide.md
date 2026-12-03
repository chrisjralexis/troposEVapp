# Tropos demonstration guide

Use this to show Tropos to clients, government stakeholders, investors and developers. Every demonstration runs the **real platform and its business logic** on synthetic data. Nothing connects to chargers, payment providers, vehicles or inverter portals.

## Launch

```
git checkout feature/tropos-phase5.5-ecosystem-acceptance   # or the latest consolidated branch
npm install
npm run demo
```

Open **http://localhost:3000/start.html**, the Experience Centre (development only; it returns 404 outside the demo profile).

| App | Address | Best viewed |
|---|---|---|
| Tropos Operations | http://localhost:3000 | Desktop |
| Tropos Energy | http://localhost:5174 | Desktop or tablet |
| Tropos Transition | http://localhost:5176 | Desktop (institutional demonstrations) |
| Tropos Driver (web build of the mobile app) | http://localhost:8081 | Browser at phone width (DevTools device mode, 390 × 844) |
| Core API | http://localhost:4000 | — |

- **Stop:** Ctrl+C stops everything the command started.
- **Check every link without opening a browser:** `npm run demo:smoke`.
- **Accounts:** all fictional (`@example.invalid`). Persona links sign in directly in the demo profile only.

## What to say before you start

- **Simulated:** chargers, payments and vehicle data. The simulator runs **faster than real time** so a session completes in seconds.
- **Not a tax invoice:** receipts say "sandbox receipt".
- **Network data:** government views cover the Tropos network, not national statistics or utility grid measurements.
- **Data quality:** every Energy figure carries its source (measured, vendor-reported, imported, calculated, estimated, simulated). Missing data is shown as missing, never as zero.

## The nine demonstrations

| # | Demonstration | Experience Centre journey | What it proves today |
|---|---|---|---|
| 1 | Renewable-energy site onboarding | Ecosystem → *Solar site onboarding and data import* | Asset register, CSV import validated before writing, per-channel provenance (imported consumption beside vendor generation), local-time reporting |
| 2 | Solar generation and performance monitoring | Ecosystem → *Solar site onboarding* (Performance), Guided → *Hotel with solar PV* | Day/month/year series in the site's time zone, completeness flags, the planned 200 kWac facility with no telemetry |
| 3 | Fault detection and maintenance response | Ecosystem → *Fault detection and maintenance response* | Alarm → work order → assigned technician (sees only their sites, no money) → closure with findings → alarm cleared → client confirms |
| 4 | EV charger network management | Guided → *Charging network operator* | Faults, a simulated reset with acknowledgement, tariff publication reaching Driver, disputes and reconciliation |
| 5 | Driver charging from discovery to completion | Driver → *Finding a compatible charger*, *Simulated charging and payment* | Station list with prices in the station's currency, the "Fits CCS2" filter, start → charging → stop; "Complete · Paid" only when the payment was taken |
| 6 | Payments and receipts | Driver → *Billing dispute and refund* | Receipt = payment = wallet debit, one tariff version. Refund decided once in Operations; the driver is notified. The monthly spend groups currencies without converting them |
| 7 | Fleet vehicle management | Guided → *Government fleet manager*; Driver → *Fleet-assigned vehicle* | Readiness and advisory schedule; the assigned vehicle appears in Driver and charges on the fleet account; ending the assignment removes it |
| 8 | Organisation and user administration | Ecosystem → *Organisations, users and ecosystem reporting*; Guided → *Platform administrator* | Inventory without customer usage; roles; deactivation is immediate |
| 9 | Ecosystem reporting | Ecosystem → *Organisations…*; Guided → *Government energy analyst* | Operator revenue per currency, decarbonisation estimates with method, privacy suppression |

## Phase 6 guided journeys (the five requested)

| # | Journey | Where | What it proves |
|---|---|---|---|
| 1 | Solar plant onboarding and generation reporting | Energy → REAP St Andrew facility → Overview (Onboarding card); Ecosystem → *Solar site onboarding and data import* | The facility is a planned project record (no invented figures); 12-step owner checklist derived from records; CSV import, provenance and local-time reporting |
| 2 | EV charging and Operations reconciliation | Driver → *Simulated charging and payment*; Guided → *Charging network operator* | Receipt = payment = debit; an unconfirmed card outcome is never re-captured; revenue never mixes currencies |
| 3 | Energy alarm through maintenance closure | Ecosystem → *Fault detection and maintenance response* | Alarm → work order → technician → closure with findings → client confirms |
| 4 | Government data submission through verification and approved reporting | Energy transition → *Government data submission to approved report* | CSV validated before storage; reviewer, then publisher (never on your own submission); a revision supersedes, never overwrites; the report card cites approvals |
| 5 | National transition progress compared with synthetic countries | Energy transition → *National progress and regional comparison* | Generation share ≠ capacity share, each with numerator and denominator; NDC economy-wide progress never inferred; only opted-in, published countries in the regional view |

**What to say about Tropos Transition:**
- All data is synthetic. Islands A and B are fictional.
- Nothing is official or supplied by any government.
- The product does not satisfy UNFCCC reporting obligations by itself.

## Resilience demonstrations (Driver)

- **Lost connection:** start a session, then switch the browser offline (DevTools → Network → Offline). The session shows "Reconnecting" with the last update, and Stop stays reachable. Back online, it recovers.
- **App restart:** reload during a session. After sign-in it reopens the session ("Reconnected to your charging session").
- **Double taps:** a second tap on Start or Stop sends nothing. The server also enforces one active session per driver.

## Screenshots

- Phase 6: `docs/screenshots/phase6/`.
- Phase 5.5: `docs/screenshots/phase5.5/`.
- Earlier phases: `docs/screenshots/phase5.1` to `phase5.4`.
