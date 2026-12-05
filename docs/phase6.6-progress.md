# Phase 6.6 progress: ecosystem QA, bug hunting, UI/UX refinement and pre-handover acceptance

| | |
|---|---|
| **Branch** | `feature/tropos-phase6.6-quality-ux`, from `faaeb99` (Phase 6.5 head; CI #220/#221 green) |
| **Draft PR** | against `feature/tropos-phase6.5-pilot-safety` |
| **Current micro-phase** | 6.6A: QA and defect remediation |
| **Defects** | [qa/defect-register.md](qa/defect-register.md) |
| **Resuming** | continue with the first checklist item that is not **Done** |

## Baseline (verified 5 Dec 2026)

`faaeb99` is the latest commit on every branch. PRs #1–#16 are open and in draft. CI runs #220/#221 are green.

Test baseline (Phase 6.5 final run, same commit):

| Suite | Result |
|---|---|
| PostgreSQL | 498/498 |
| Browser | 104/104 |
| PGlite | 496 + 2 skipped |
| Shared | 60 |
| Driver unit | 46 |

## 6.6A checklist

| # | Item | Status |
|---|---|---|
| A | Driver payment status consistency (`under_review`, receipts, top-up) | **Done** (D66-01…04) |
| B | Operations quiet refreshes vs sensitive actions | **Done** (D66-05); server-side claims verified: a concurrent second decision gets 409 |
| C | Provider lookup: multiple disagreeing records | **Done** (D66-06) |
| D | Energy regression tests missing from Phase 6.5 | |
| E | Operations export coverage (10 screens) and formula injection | |
| F | Time zones and regional formatting | |
| G | Debt: CI action deprecations, advisories, types | |
| — | Screen inventory (docs/qa/screen-coverage.md) and exploratory browser run with console/network capture | |
| — | Failure injection (HTTP codes, slow, offline, double submit) | |
| — | Cross-application workflows | |
