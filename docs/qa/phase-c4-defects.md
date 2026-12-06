# Phase C.4 defects (Transition assurance)

**Branch:** `feature/tropos-c4-transition-assurance`, from `f49beb5` (C.3 tip, draft PR #20).

**Status values:** as in `consolidated-defect-register.md` (Fixed, Open, Decision, Blocked).

**"Reproduced"** means the regression test was shown failing on the code before the fix.

| ID | Severity | Summary | How reproduced | Status | Fix (commit) | Regression evidence |
|---|---|---|---|---|---|---|
| CI-292 | Medium (CI) | `public-data.test.ts` regex over serialised JSON matched a timestamp ("…28.599") and failed CI run 47701765613 | CI log | **Fixed**: structural detector (exact numbers, ISO timestamps skipped, whole numeric tokens in text) | `946d778` | `test/disclosure.ts`; deterministic false-positive and true-positive tests |
| C4-PD-01 | **High (licensing)** | Restricted (IEA-derived) values were disclosed in ingestion conflict messages, i.e. the run report and the admin quality summary | Extended structural check over the ingestion result and `/v1/public-data/quality` | **Fixed**: diagnostics quote values only when the indicator is cleared for display | `946d778` | `public-data.test.ts` (6.7.3 B) |
| MRV-01 | **High (MRV)** | `systems=GD-MAIN,GD-MAIN` doubled the numerator and denominator (35,600 / 433,600 MWh instead of 17,800 / 216,800); results also depended on selection order | `c4-mrv.test.ts`; numbers confirmed by probe | **Fixed**: `parseSystemSelection` refuses repeated, blank, unknown and other-country entries (400) and returns canonical order; calculators de-duplicate defensively | `17f6079` | `c4-mrv.test.ts`, `c4-transition-mrv.test.ts` |
| MRV-02 | **High (MRV)** | In incomplete 2023, distributed solar showed 4,300 MWh with no coverage, although Carriacou had not declared it and Petite Martinique reported nothing | `c4-mrv.test.ts` | **Fixed**: shared `generationMix` gives coverage, a basis (`total` or `reported_subtotal`, a lower bound), and reporting, missing and partial systems; the chart shows "at least" with the gaps | `17f6079` | `c4-mrv.test.ts`; matrix M17b |
| MRV-03 | **High (MRV)** | Regional 2023: `comparable: true` with one country and an unavailable indicator | `c4-mrv.test.ts` | **Fixed**: `assessComparability` assesses each indicator over usable values; `insufficient_information` is distinct from `incomparable`; the UI follows | `17f6079` | `c4-mrv.test.ts`, `c4-transition-mrv.test.ts` |
| MRV-04 | Low (method clarity) | NDC progress against a baseline declared in the NDC did not say that its definition is unchecked | Matrix review (M20) | **Fixed**: `baseline.compatibility = definition_unconfirmed`, with a note shown in the UI | `a83ec25` | matrix M20 |
| GOV-01 | Medium (workflow) | Transition CSV over ~64 KB was refused ("request body too large") although the schema documents 2 MB; same in the web proxy | `c4-governance.test.ts`, failing without the fix | **Fixed**: 4 MB transport limit for submission and preview in Core and the proxy; over 2 MB of CSV is a clear refusal | `5f4081f` | `c4-governance.test.ts`; `proxy-origin.test.mjs` |

## Gaps recorded (not defects)

- **ONB-01:** jurisdictions, agencies, systems and Transition members can only be created by developer SQL or the seed (no admin API or invitation flow). See `c4-jurisdiction-onboarding-checklist.md`.
- **Method limitations** (matrix): demand and losses are not calculated; EV registrations are not modelled; CO₂ only, with an unverified factor; every method is draft.
