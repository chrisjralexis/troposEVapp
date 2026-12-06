# Public data in Tropos (Phase 6.7)

**What it is.** Tropos can now hold public, legally reusable reference data alongside its synthetic demonstration
data and, later, authorised operational data. World Bank indicators come first. Each value says:
- who published it;
- under what licence;
- which dataset version it came from;
- when it was retrieved.

**What it is not.** Public figures describe countries. They are not activity on Tropos-connected assets, and Tropos
has not verified them independently. Publicly accessible is not the same as openly licensed.

| Document | Contents |
|---|---|
| [source-register.md](source-register.md) | Every source, with its licence status and evidence (GREEN / AMBER / RED) |
| [licensing-matrix.md](licensing-matrix.md) | What each status allows: storage, display, API, export, committed files |
| [data-dictionary.md](data-dictionary.md) | Tables, fields, provenance values, indicators |
| [permission-requests.md](permission-requests.md) | Institutional permissions still needed |
| [../phase6.7-progress.md](../phase6.7-progress.md) | Progress, blockers and next steps |

## Architecture

```
packages/shared/src/public-data/    the source register, licence policy (allowedUse), territories, World Bank parser
scripts/public-data/fetch-worldbank.mts   fetches a snapshot bundle (allowed hosts only; raw bodies + SHA-256)
.github/workflows/public-data-snapshot.yml  runs the fetcher on GitHub Actions; the bundle is a build artifact
services/core-api/src/services/public-data.ts   ingestion: validates, licence-checks, versions, reports
database/migrations/0037_public_data.sql        public_* tables, RLS (customer_visible), immutable history
services/core-api/src/modules/public-data.ts    GET /v1/public-data/sources | observations | observations.csv
scripts/check-public-data.ts                    `npm run check`: no data file without licence evidence
apps/transition  →  "Public data" section        country profile + source register
```

**Public data is kept separate from everything else.**
- It lives in its own `public_*` tables, with no tenant column and no link to sites, sessions or customer records.
- The application role can only read it, and only for indicators whose licence allows display; row-level security enforces this.
- History is never overwritten. A new dataset version with a different value adds a row and supersedes the old one.
- A year the publisher left empty is stored as `null` with provenance `unavailable`, and shown as "—".

## Ingestion procedure

1. **Retrieve.** Run the "Public data snapshot" workflow, by hand or on a change to the fetcher. It writes `worldbank-snapshot.json` as a build artifact.
   - Locally, with network access: `npx tsx scripts/public-data/fetch-worldbank.mts --out snapshot.json`.
2. **Ingest:** `npm run public-data:ingest -w @tropos/core-api -- snapshot.json`.
   - The output lists every indicator's licence status and evidence, and every rejected record.
   - The run and its quality report are kept in `public_ingestion_runs`.
3. **Review.** Before anything is shown to customers, confirm the evidence: an indicator is GREEN only when its own World Bank metadata states CC BY 4.0. Record the review date and reviewer in the register.
4. **Commit the bundle (optional),** for demonstrations and tests, under `data/public/worldbank/`.
   - `npm run check` refuses the file unless every indicator in it carries CC BY 4.0 evidence.
   - The seed loads committed bundles in demo and test.
5. **Suspend a source** whose terms change: set `suspended` on `public_data_sources`. Ingestion stops and nothing from it is shown or exported until it is cleared.

**Security:**
- **Outbound requests:** only to each source's `allowedHosts`.
- **Responses:** treated as untrusted input; the parser coerces nothing and rejects rows for another country or indicator.
- **API keys:** none are used for the World Bank. Future keys, such as Open Charge Map's, belong in the server's secret store, never in a browser bundle or a log.

## Testing

All tests use clearly labelled **synthetic** fixtures (dataset versions dated 2099) and need no network:

| Test file | What it covers |
|---|---|
| `packages/shared/test/public-data.test.ts` | Licence policy, parser, commit guard |
| `services/core-api/test/public-data.test.ts` | Ingestion, revisions, immutability, licence gating, suspension, API, CSV, cross-tenant |
| `tests/e2e/transition.spec.ts` ("Phase 6.7") | Rendering rules and accessibility |
