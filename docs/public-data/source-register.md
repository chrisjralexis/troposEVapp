# Public data source register

**Source of truth:** `packages/shared/src/public-data/sources.ts`. This page is a readable summary, also served by `GET /v1/public-data/sources` and shown in Transition → Public data.

**Status as of 6 Dec 2026.** No licence page could be opened from the development environment: its network policy blocks the publishers' hosts. Statuses therefore stay conservative, and every "pending" item must be checked on the live page before the status changes.

| Source | Publisher | Licence (as recorded) | Status | Integration | Notes |
|---|---|---|---|---|---|
| `worldbank.wdi` | World Bank: World Development Indicators | CC BY 4.0 for most series; some carry third-party terms | **AMBER** (source); indicators become GREEN one by one | Adapter ready; no live import yet (§ blockers) | An indicator is GREEN only if **its own metadata** states CC BY 4.0. The evidence is stored with the indicator |
| `nasa.power` | NASA Langley Research Center, POWER project | To confirm on the referencing page | AMBER | Blocked: host not reachable | Resource assessment only; never a substitute for measured data |
| `solargis.gsa` | World Bank Group / ESMAP (Solargis): Global Solar Atlas | CC BY 4.0, to verify with additional terms | AMBER | Reference only | No bulk API assumed |
| `unfccc.ndc` | UNFCCC: NDC Registry | UNFCCC terms of use | AMBER | Reference only | Document links only; no copied text, charts or extracted datasets |
| `osm` | OpenStreetMap contributors | ODbL 1.0 | AMBER | Reference only | Share-alike separation to implement; no use of public tile servers at scale |
| `openchargemap` | Open Charge Map | Per record and provider | AMBER | Blocked: needs an API key (none created) | Listings are not live availability |
| `grenlec.reports` | GRENLEC | Not granted | AMBER | Reference only | Permission request listed |
| `purc.gd` | PURC Grenada | Unknown | AMBER | Reference only | |
| `caricom` | CARICOM Secretariat | Unknown | AMBER | Reference only | Membership list in `territories.ts`, marked for verification |
| `ccreee` | CCREEE | Unknown | AMBER | Reference only | |
| `irena` | IRENA | Terms restrict use to non-commercial purposes by default | **RED** | Reference only | Not ingested into a commercial dataset |

**Reference facts from the Phase 6.7 brief** (World Bank display values for Grenada; Grenada NDC 3.0):
- They are **not** entered as data.
- The World Bank values will come from the API itself, as exact values with their dataset version, once a snapshot is ingested.
- The NDC items need rights clearance first.
