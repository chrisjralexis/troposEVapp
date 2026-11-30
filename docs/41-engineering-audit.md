# 41 · Phase 4 engineering audit (internal)

**What this is:** an internal code and architecture review by the development team on branch
`feature/tropos-phase4-production-engineering`, starting from Phase 3 (`641fccb`).
**What this is not:** an independent third-party security assessment or penetration test. Those
remain required before external users are invited (`docs/17-release-gates.md`, gate C).

**Method:** read every Core module, the RBAC model, migrations, both web servers, the Driver state
layer and the deployment files; count and classify privileged database paths; trace authorization for
each role; run the suites on PGlite and PostgreSQL 16. Every fix below has an automated regression test.

Severity: **High** (data exposure or account takeover possible) · **Medium** (weakens a control or
blocks safe operation) · **Low** (hygiene, maintainability, performance headroom).

## Findings

| ID | Area | Sev. | Finding | Status |
|---|---|---|---|---|
| A-01 | Authorization | **High** | `platform_admin` held every permission in every organisation: platform staff could read any customer's sessions, payments, energy data and host statements by role alone | **Fixed** — platform scope only; customer data via scoped, ≤ 8 h support-access grants approved by a second person (`test/platform.test.ts`) |
| A-11 | Authorization | **High** | Platform staff could invite themselves or a colleague into a customer organisation and gain its data | **Fixed** — self-invitation refused; platform admins cannot join customer organisations |
| A-02 | Sessions | Medium | Web apps kept access and refresh tokens in `sessionStorage` (readable by any XSS) | **Fixed** — refresh token in an HttpOnly SameSite=Strict cookie via `/bff`; access token in memory (`tools/bff.mjs`, BFF tests, staging smoke) |
| A-03 | Headers | Medium | Energy had no production server, so no CSP or hardening headers | **Fixed** — `apps/energy/server.mjs` with strict CSP, COOP, frame denial, optional HSTS |
| A-04 | Secrets | Medium | Rotating `SESSION_SECRET` signed everyone out | **Fixed** — key id + `SESSION_SECRET_PREVIOUS` verification window |
| A-05 | Abuse | Medium | Only per-IP limits: one account or stolen token could flood from many addresses | **Fixed** — per-account limit (`RATE_LIMIT_PER_USER_PER_MIN`) |
| A-06 | Webhooks | Medium | One shared webhook secret for every provider; no rotation | **Fixed** — `PAYMENT_WEBHOOK_SECRET_<PROVIDER>` with current/previous |
| A-07 | Privacy | Medium | Site-host views exposed small session counts | **Fixed (provisional)** — `HOST_REPORT_MIN_SESSIONS` default 5; **REAP must approve the threshold** |
| A-09 | Uploads | Medium | Uploaded files were served without malware scanning | **Fixed** — quarantine → ClamAV (clamd INSTREAM) → stored/rejected; production refuses to run unscanned. Needs a clamd sidecar in each environment |
| A-10 | Audit | Medium | Audit log append-only for the app role but without tamper evidence against privileged edits | **Fixed** — hourly hash-chain seals, verification endpoint, alert on break |
| A-15 | Governance | Medium | One administrator could shorten retention (deleting data sooner) | **Fixed** — `retention_shorten` approval (two-person) |
| A-13 | Data access | Medium | ~160 privileged (`db.sys`) calls bypass RLS; correctness depends on code checks | **Mitigated** — reviewed inventory `docs/security/privileged-paths.json` and a test that fails on any unreviewed new call |
| A-08 | Privacy | Low | Unlimited full personal-data exports | **Fixed** — 5 per day, each a security event |
| A-12 | Monitoring | Low | No security event stream | **Fixed** — `security_events` (hashed client address) with thresholds → alerts |
| A-14 | Correctness | Low | Session tokens verified on the wall clock while issued on the application clock | **Fixed** |
| A-16 | Deployment | Medium | Docker image never built in CI; production runs TypeScript through `tsx` | **Fixed (P2):** esbuild bundle (`dist/server.mjs`), multi-stage non-root image, CI builds the image and runs a 14-check container smoke test |
| A-17 | Regionalisation | Medium | `XCD` and `America/Grenada` hard-coded in charging, wallet, reports and energy modules | **Partly fixed (P3):** versioned territory configuration with two-person activation; energy summaries, performance, reports and tariff audit use the territory currency, zone and factor; Caribbean currencies in the money type. **Open:** consumer wallet, top-ups, fleet statements and host statements still assume XCD (Grenada-only today) — about 8 h before a second territory goes live |
| A-20 | Product | Medium | Operations lacks UIs for payment reconciliation, vendor connections and platform administration (APIs exist) | **Fixed (P4):** Approvals & access, Incidents & security, Integrations & jobs, Territories (admin); Payment reconciliation (operator). e2e + axe on the new screens |
| A-22 | Charging | Medium | No offline-transaction reconciliation for chargers that reconnect | **Fixed (P5):** CSMS-independent ingestion (`csms.ts`) recovers interrupted sessions from late/offline ends, holds unmatched transactions, flags energy mismatches and silent transactions; tested on PGlite and PostgreSQL. Not yet run against real CitrineOS/hardware (docs/48) |
| A-21 | Performance | Low | Hot lookups (sessions by site/end time, payments by session/provider ref, documents by owner) rely on partial indexes or scans | **Fixed (P7):** measured with `EXPLAIN ANALYZE` at three synthetic tiers; migration 0015 adds 5 indexes (tier L: 22→0.23 ms, 12.5→0.03 ms, 7.4→0.04 ms, 1.2→0.07 ms, 30.6→3.8 ms). docs/50 |
| A-18 | API design | Low | Lists use fixed limits (100–500) without cursor pagination | Accepted for beta; backlog |
| A-19 | Maintainability | Low | `OpsApp.tsx` (1,472 lines) and `live.ts` (753) carry most Operations logic | Accepted (design preservation); split when screens change |
| A-23 | Scalability | Low | The engine runs inside the API process by default | **Fixed (P2):** `ENGINE=off` on API replicas and one worker in compose; worker liveness monitored |
| A-25 | Accessibility | Medium | The Operations design shell fails WCAG AA colour contrast in places: the sidebar sub-label (#8FB3B2 on #174C4F, 4.24:1), and grey #6B6E7A text on #EDEBE6 (4.26:1) and on #F3F1EC pills (4.49:1). Found by axe on the React console. | **Open — design decision.** Not changed unilaterally, because the visuals are the approved Claude Design. Proposed fix: darken the grey to #5F6270 and the sub-label to #A9C6C5 (both ≥ 4.5:1), with designer/REAP sign-off. About 1 h. |
| A-26 | Data integrity | Medium | The migration runner recorded only file names, so editing an applied migration was silently ignored. A stale database could then differ from a fresh one. Found when the territory history was empty after the seed's `TRUNCATE … CASCADE` followed a user FK. | **Fixed:** each migration's SHA-256 is recorded and drift fails outside development/test. `territory_versions.changed_by` no longer has an FK to users. |
| A-24 | Maintainability | Low | Driver `AppState.tsx` (≈ 900 lines) | Partly reduced: live features (`useLiveDriver`) and navigation rules (`navigation.ts`, P4) extracted; further split when screens change |

## Areas reviewed without new findings

* **Tenant isolation:** RLS on every tenant table; cross-tenant ids return 404; negative tests for every endpoint.
* **Financial calculations:**
  - Integer minor units throughout.
  - VAT split from VAT-inclusive prices, per tariff version; net + VAT = gross asserted per row.
  - Refunds capped at the refundable amount inside a locked transaction.
  - Capture only on a verified webhook; daily reconciliation.
  - Receipts numbered gap-free.
* **Authentication:** OIDC verification (issuer, audience, JWKS); MFA for privileged roles; refresh rotation with reuse detection; immediate revocation.
* **Error handling:** central `onError` with correlation ids. Unexpected errors are captured (redacted); clients see coded errors, never stack traces.
* **Dependencies:** no high/critical advisories in production dependencies. Three moderate advisories in Expo build tooling remain (`npm audit`).

## Preparing for the independent penetration test

Scope to give the testers:
- Core API (OpenAPI in `docs/api/openapi.yaml`).
- Operations and Energy web servers, including `/bff`.
- Driver (web build and native once built).
- The staging environment once provisioned.

Material to provide:
- Test accounts per role (synthetic).
- The threat model (`docs/17-release-gates.md`).
- This audit, `docs/25-security-review.md` and the privileged-path inventory.

Out of scope until authorised: real chargers, payment providers, vendor APIs.
