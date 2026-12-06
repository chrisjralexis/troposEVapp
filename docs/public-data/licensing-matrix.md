# Licensing and permissions matrix

**Enforcement points (Phase 6.7.1 closeout):**
- `/v1/public-data/profile` and `/compare` (Tropos screens) need display, also enforced by row-level security;
- `/v1/public-data/observations` (customer API) needs `api_permitted`;
- `/observations.csv` needs `exportable`;
- ranking in `/compare` needs `derivatives_permitted`;
- `npm run check` needs `publicRepository`.

The rule is implemented once, in `allowedUse()` (`packages/shared/src/public-data/licence.ts`). It is applied:
- in Core at ingestion (storage), in the database (display, through row-level security) and in exports;
- in `scripts/check-public-data.ts` for committed files.

| Use | GREEN | AMBER (and unknown) | RED |
|---|---|---|---|
| Store in Tropos Core | If storage is permitted | Only for internal licence review, and only if storage is permitted | No |
| Display to signed-in users | If commercial reuse is permitted (with conditions) | No | No |
| Customer API | Also needs redistribution | No | No |
| Export (CSV, reports), values as published | Also needs redistribution | No | No |
| Derived figures (rankings, comparisons ordered by value, aggregates) | Needs derivatives | No | No |
| Commit a data file to the (public) repository | Also needs `publicRepository` clearance (separate from redistribution); the file must pass the integrity check | No | No |

**Conditions always apply.**
- Every displayed or exported value carries the source's attribution line, the licence name and the dataset version.
- A source can be **suspended** at any time (for example after a licence change). Suspension stops ingestion and hides it everywhere.

| Permission value | Meaning |
|---|---|
| `permitted` | Allowed without conditions |
| `conditional` | Allowed with conditions, usually attribution (CC BY 4.0) |
| `not_permitted` | Not allowed |
| `unknown` | Treated as not allowed |
