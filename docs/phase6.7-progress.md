# Phase 6.7 progress: Caribbean public data integration and intelligence

| | |
|---|---|
| **Branch** | `feature/tropos-phase6.7-public-data`, from the Phase 6.6 head (`304bdd3`); the later 6.6 fix is merged forward |
| **Current micro-phase** | 6.7.1: public-data foundation and Grenada baseline |
| **Live data imported** | **None yet** (see "Blockers") |

## Phase 6.6 status at the start

Phase 6.6 was complete except for one item:
- **D66-21:** a WebKit-only overflow on the Energy Data tab at 390 px. The new cross-browser CI job found it.
- A fix is on the 6.6 branch (`ca70b27`), awaiting that job's verification.

Everything else was green in CI:
- PostgreSQL, PGlite and the browser end-to-end suite;
- Docker;
- the 6.6 owner acceptance guide (pending acceptance by the owner).

## 6.7.1 report

### What was built

| Area | Delivered |
|---|---|
| Source register | 11 sources with licence status, the four permissions, attribution, third-party restrictions, coverage, review fields and integration state (`packages/shared/src/public-data/sources.ts`); served by `GET /v1/public-data/sources`; shown in Transition |
| Licence controls | `allowedUse()`: unknown = AMBER; AMBER and RED never leave Tropos. Enforced at ingestion (storage), in the database (row-level security on `customer_visible`), in exports (`exportable`) and in `npm run check` (committed files need their own CC BY 4.0 evidence) |
| Schema (0037) | Sources, indicators (effective licence plus evidence), immutable versioned observations (revisions add rows; `NULL` = unavailable), ingestion runs with quality reports; no tenant column; the app role is read-only |
| World Bank adapter | Strict v2 parser (wrong country or indicator, malformed values, duplicates, pagination and API errors are rejected); per-indicator licence from metadata; idempotent, versioned ingestion; CLI `npm run public-data:ingest` |
| Retrieval | `scripts/public-data/fetch-worldbank.mts` (host allowlist, backoff, timeouts, raw bodies with SHA-256) and the "Public data snapshot" workflow |
| Transition | New **Public data** section: cleared indicators with latest value and year, recent years ("—" when unpublished), source, licence, dataset version, retrieval date, CSV with attribution, and the full source register |
| Territories | 15 Caribbean territories with ISO codes, World Bank codes (Montserrat: none), OECS flag, UNFCCC Party flag; CARICOM membership marked **unverified** |
| Docs | `docs/public-data/`: README (architecture and procedures), source register, licensing matrix, data dictionary, permission requests |

### Datasets actually imported

**None.** No real observation is in any Tropos database.

**What did happen:** the snapshot workflow ran successfully on GitHub Actions (run 47605480902, 6 Dec 2026). It retrieved the World Bank responses for the 8 indicators × 14 World Bank-covered territories, plus each indicator's metadata, and stored them as a build artifact.

**Why they're not imported:** this session could not download that artifact. The artifact store redirects to a storage host that the session's network policy blocks. A second route, printing the bundle into the job log, was refused by the session's safety controls as a way round the network policy, and I did not pursue it.

Records, indicators, years and territories imported: **0**. No licence has been confirmed from live evidence: every World Bank indicator remains AMBER, so nothing is shown to users.

### Blockers and how to clear them (owner's choice)

1. **Ingest the existing artifact** (simplest; about 5 minutes):
   1. Download `worldbank-snapshot` from the workflow run on GitHub.
   2. Run `npm run public-data:ingest -w @tropos/core-api -- worldbank-snapshot.json` against a demo database. The output shows each indicator's licence evidence.
   3. Optionally, commit it under `data/public/worldbank/` once `npm run check` accepts it.
2. **Or allow the hosts in this environment's network settings:** `api.worldbank.org`, plus `power.larc.nasa.gov` for 6.7.3. Then the next session can fetch and ingest directly.
3. **Licence evidence:** the brief's licence pages (World Bank terms, NASA referencing, Global Solar Atlas FAQ, UNFCCC terms, OSM, Open Charge Map, IRENA) could not be opened here. Statuses are recorded conservatively, and the reviews are pending.

### Screens tested

Transition → Public data:
- with synthetic routed data: rendering rules, attribution, "—", accessibility;
- with nothing cleared: the empty state;
- plus the screen sweep at 390 and 1440 px.

### Tests

| Suite | Result |
|---|---|
| Shared `public-data.test.ts` | 10/10 (licence policy, parser, commit guard; synthetic fixtures) |
| Core `public-data.test.ts` | 10/10 (ingestion, idempotency, revisions, immutability, AMBER gating in API and CSV, untrusted input, suspension, sign-in, attribution, cross-tenant) |
| Transition e2e | 15/15 including 2 new |

**Two existing Core tests time out locally** (`hardening` A-07 and `report-integrity` §11; about 6 s against a 5 s limit). The same failure occurs with every 6.7 change removed, so the cause is the slower machine in this session. They passed in CI on the 6.6 branch.

### Security and data-quality findings

- **Migration fix during development:** a partial UNIQUE index for "one current row" made revisions silently count as unchanged. It was replaced by a plain index; the ingestion run is the only writer.
- **Partial snapshots:** a snapshot without an indicator's metadata used to reset that indicator to AMBER, erasing earlier evidence. Now only metadata present in the bundle changes a licence.
- **CSV attribution lines** are fixed register text, written unquoted. Data cells stay formula-safe.

### Remaining gaps (6.7.1)

- Real ingestion and licence confirmation (above).
- Grenada reference cross-checks against the brief's published values: to do once data is ingested (exact API values with their dataset version).
- The brief's NDC reference facts: not entered until their reuse rights are cleared.

## Next steps

1. Clear the World Bank blocker (option 1 or 2 above), ingest, review the licence evidence, and commit the cleared bundle.
2. **6.7.2:**
   - regional comparisons across the 14 territories (World Bank);
   - coverage and quality dashboard from `public_ingestion_runs`;
   - CARICOM membership verified on caricom.org;
   - NDC register as document references.
3. **6.7.3:**
   - NASA POWER adapter (host access needed);
   - Open Charge Map adapter against labelled fixtures (no key);
   - Energy modelled-output layer kept separate from measured data;
   - Operations and Driver reference layers.
4. **6.7.4:**
   - scheduled refreshes;
   - source suspension UI;
   - Experience Centre testing modes;
   - Replit port mapping (Transition on a supported port such as 4200);
   - handover.
