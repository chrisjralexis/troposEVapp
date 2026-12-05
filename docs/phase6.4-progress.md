# Phase 6.4 progress: reliability, maintainability, public-repository hardening and release-candidate preparation

| | |
|---|---|
| **Branch** | `feature/tropos-phase6.4-release-hardening`, from `79629ad` (verified Phase 6.3 head; CI run #183 green) |
| **Draft PR** | to be opened against `feature/tropos-phase6.3-handover` |
| **Resuming** | start from the first workstream below that is not **Done**; each ends with a commit |

## Verified baseline (5 Dec 2026)

| Item | State |
|---|---|
| Branch head | `feature/tropos-phase6.3-handover` = `79629ade6728eede886af45f241c987c29e3f256`; no newer work on any branch |
| Pull requests | #1–#14 open, in draft, in a linear stack; 124 commits ahead of `main` |
| History | 126 commits reachable from all refs. One branch, `tropos-operations-handoff` (original Operations handoff), is outside the stack and was included in the history scan |
| Tests and schema | 470 PostgreSQL API tests, 92 browser tests, 88 tables, 220 API operations (Phase 6.3 report) |

## Workstreams (in priority order)

| # | Workstream | Status | Checkpoint |
|---|---|---|---|
| A | Public repository security and IP | **Done** | WS-A commit |
| B | Operations data reliability | | |
| I | Flaky Driver finalisation test, regression stability | | |
| C, D, E, F, G, H | Finance, time zones, maintainability, Transition, OpenAPI, Experience Centre | | |
| J | Release documentation, verification suite, report, PR | | |

## A. Public repository security and IP: done

**Scanner** (`scripts/check-secrets.mjs`, rewritten):
- **Coverage:** every tracked text file, including design references (previously skipped). It runs credential rules (private keys, AWS, Google, Stripe, GitHub, Slack, npm, Expo, JWT, database URLs, secret assignments) and personal-data rules (e-mail addresses on real domains, Caribbean telephone numbers on real exchanges).
- **Skips:** each skipped file is reported with its reason (binaries, the generated lockfile, the vendored Leaflet bundle; `--verbose` lists them). Files over 5 MB are reported, not silently ignored.
- **No values in output:** findings are printed as path:line, rule and a fingerprint, so public CI logs cannot leak them.
- **Narrow, documented exceptions:** `docs/security/scan-allowlist.json` names one path and one rule each; there are 3 fixtures.
- **History mode:** `npm run check:secrets:history` scans every line added in every commit reachable from any ref. Accepted historical findings are listed by fingerprint only. Procedure: `docs/security/history-scan.md`.
- **Tests:** `scripts/tests/check-secrets.test.mjs` plants a credential and contact details in a throwaway repository, checks that they fail the scan and are never printed, and checks that reserved domains pass. It runs in `npm run check` and in CI.

**Findings:**
- **Credentials:** no real credential anywhere in the 126 commits. The only credential-shaped string is a fabricated test token.
- **Personal data:**
  - two telephone numbers on real exchanges in the design prototypes are replaced with fictitious ones;
  - the invented contacts on real domains were replaced in Phase 6.3;
  - both remain in history, and a rewrite needs REAP approval (D-11).
- **Details:** given to the owner privately, not in this repository.

**CI hardening** (`.github/workflows/ci.yml`):
- every third-party action is pinned to a full commit SHA (the same code as the `v4` tags);
- `persist-credentials: false` on every checkout;
- the existing read-only token and the absence of secrets are documented, so pull requests from forks have nothing to steal;
- the scanner tests run in CI.

**Settings:**
- This session cannot read branch protection, secret scanning, code scanning or Actions settings (403).
- Dependabot alerts were confirmed **disabled**, and no rulesets exist.
- An owner checklist is in `docs/security/history-scan.md`.

**Policy and IP:**
- `SECURITY.md` asks for private reporting through GitHub's private vulnerability reporting. REAP must enable it; no e-mail address is invented.
- The README states that the repository is public but **not open source** (`UNLICENSED`); the wording is for REAP to confirm, and no licence was added.
- Licence inventory: 529 production packages, none flagged; 8 declare no licence in their metadata (check before distribution).
