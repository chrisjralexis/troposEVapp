# Licensing and permissions matrix

The rule is implemented once, in `allowedUse()` (`packages/shared/src/public-data/licence.ts`). It is applied:
- in Core at ingestion (storage), in the database (display, through row-level security) and in exports;
- in `scripts/check-public-data.ts` for committed files.

| Use | GREEN | AMBER (and unknown) | RED |
|---|---|---|---|
| Store in Tropos Core | If storage is permitted | Only for internal licence review, and only if storage is permitted | No |
| Display to signed-in users | If commercial reuse is permitted (with conditions) | No | No |
| Customer API | Also needs redistribution | No | No |
| Export (CSV, reports) | Also needs redistribution **and** derivatives | No | No |
| Commit a data file to the (public) repository | Also needs redistribution; the file must carry its own licence evidence | No | No |

**Conditions always apply.**
- Every displayed or exported value carries the source's attribution line, the licence name and the dataset version.
- A source can be **suspended** at any time (for example after a licence change). Suspension stops ingestion and hides it everywhere.

| Permission value | Meaning |
|---|---|
| `permitted` | Allowed without conditions |
| `conditional` | Allowed with conditions, usually attribution (CC BY 4.0) |
| `not_permitted` | Not allowed |
| `unknown` | Treated as not allowed |
