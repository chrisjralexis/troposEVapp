# 93 · Infrastructure schedule, sizing and budget scenarios (C.9.1.4)

**Status: planning figures, not quotes. Nothing has been bought or provisioned.** Every account is opened in
REAP's name, only after REAP approves (Gate C, owner register OA-09 to OA-14). Prices were read from official
pricing pages on **9 Dec 2026**. Figures marked *confirm* could not be read from an official page in this session
and must be checked before any approval. This document supersedes the price anchors in
[43](43-infrastructure-costs.md) for the reference architecture below.

## 1. Reference architecture (closed beta and pilots)

| Component | Reference choice | Alternative | Notes |
|---|---|---|---|
| DNS, TLS at the edge, WAF | Cloudflare: **DNS only** for private staging; **proxied** with Full (strict) TLS only for production, using `compose.edge-cloudflare.yml` ([C.9.2 §1](qa/c9.2-deployment-and-recovery-evidence.md)) | Registrar DNS + Caddy/Let's Encrypt only | DNS changes need REAP's approval ([81](81-domains-dns-and-website.md)) |
| Application host | One VM running **Dokploy** ([80](80-dokploy-staging-package.md)) | DigitalOcean App Platform, Render | Runs api, worker, three web servers, ClamAV. Never the database |
| Database | **Managed PostgreSQL 16** with point-in-time recovery, TLS `verify-full` | Lightsail PostgreSQL, RDS | Non-superuser roles per `deploy/managed-db-setup.sql`; `scripts/db-tls-assurance.mjs` must pass |
| Object storage | S3-compatible private bucket with versioning (e.g. DigitalOcean Spaces) | AWS S3, Cloudflare R2 | `OBJECT_STORAGE=s3` is mandatory outside rehearsal |
| Identity | OIDC provider with MFA ([94](94-identity-and-email-activation.md)) | — | Authorization code + PKCE |
| E-mail | Transactional provider over SMTP (STARTTLS) | HTTP API adapter, only once justified ([94 §4](94-identity-and-email-activation.md)) | `MAIL_PROVIDER=off` until approved |
| Monitoring | Uptime checks on `/healthz` and `/readyz`, alert webhook, error reporting | Provider monitoring | Incident owner: OA-27 |
| Image registry | GHCR, private package, digest-pinned deploys | Provider registry | Publishing is Gate B (OA-24) |

## 2. Is 4 vCPU / 8 GB enough? Measured answer

Measured in the local deployment rehearsal ([qa/c9.1-deployment-rehearsal.md §4](qa/c9.1-deployment-rehearsal.md)),
with the hardened stack and the managed database **excluded**, because it is not on the VM:

* **Steady state:** about 1.3 GiB for all application containers. ClamAV accounts for about 1.0 GiB of that, the API 46–72 MiB, the worker about 45 MiB, and each web server 12–27 MiB.
* **Under synthetic load** (620 req/s, 0 errors, p95 ≤ 79 ms): the API used about 1.2 cores. PostgreSQL used about 1.6 cores, which falls on the managed database, not the VM.
* **Headroom needed:** Dokploy, its proxy (Traefik), the OS, and ClamAV briefly holding two signature sets during a reload (up to about 2 GiB extra).

**Conclusion:** **4 vCPU / 8 GB is sufficient** for closed beta and the first pilots, with comfortable headroom.
**2 vCPU / 4 GB** is the technical floor, but it is fragile during ClamAV signature reloads and image pulls, so it is not recommended.
Re-measure on the real VM during staging acceptance. Local numbers are not cloud numbers.

## 3. Unit prices (official pages, 9 Dec 2026)

| Item | Price (USD/month) | Source |
|---|---|---|
| DigitalOcean Basic Droplet, 4 vCPU / 8 GB | **48** | digitalocean.com/pricing/droplets |
| DigitalOcean Basic Droplet, 2 vCPU / 4 GB | 24 (*confirm*) | same page |
| Droplet weekly backups | about 20% of the Droplet price (*confirm*) | same page |
| DigitalOcean Managed PostgreSQL, 1 node, 2 GB RAM | **≈ 30.45** (the docs page states 30) | docs.digitalocean.com/products/databases/postgresql/details/pricing |
| Managed PostgreSQL high availability | + one standby node at the same price as the primary | same page. **Note:** DigitalOcean announced restrictions on standby nodes and large plans in Standard Edition from 30 Nov 2026, so confirm the edition before choosing HA |
| DigitalOcean Spaces | **5** for 250 GiB storage + 1 TiB transfer; then 0.02/GiB | digitalocean.com/products/spaces |
| Cloudflare Free plan (DNS, proxy, universal TLS) | 0 (*confirm* the plan's features) | cloudflare.com/plans |
| GHCR private packages | within the GitHub plan's included storage and transfer (*confirm*) | GitHub billing docs |

## 4. Scenarios: infrastructure only

The totals are monthly, before tax and before any credits.

| # | Scenario | Bill of materials | Infra / month |
|---|---|---|---|
| 1 | **Local rehearsal** (what C.9.1 did) | Developer machine, mock IdP, local PostgreSQL | **0** |
| 2 | **Closed-beta staging** (recommended next step) | 4/8 Droplet 48 + backups ≈ 9.60 + managed PG single node ≈ 30.45 + Spaces 5 + Cloudflare 0 | **≈ 93** |
| 3 | **Pilot** (staging kept + separate pilot production) | Scenario 2 ≈ 93 + production Droplet 48 + backups ≈ 9.60 + managed PG primary + standby ≈ 61 + Spaces 5 | **≈ 217** |
| 4 | **Early commercial** | Two app VMs behind a load balancer, larger HA PostgreSQL, separate worker, log retention | **To be quoted** from live pricing when OA-18 pricing is decided. It is not estimated here because the plan sizes depend on customer volume |

Scenario 2 sits inside the staging budget range previously given to REAP (OA-14: USD 45–180, to be verified).

## 5. Other costs (kept separate from infrastructure)

These are not infrastructure. They are listed so that nothing is forgotten, and no amounts are given here:

* domain registration and renewal;
* the identity provider's plan (if MAU-based);
* the e-mail provider's plan;
* error-reporting and uptime-monitoring plans beyond free tiers;
* the AI pilot allowance (illustrative USD 25–50/month: **not approval to spend**, OA-16);
* the independent penetration test (OA-21) and the manual accessibility review (OA-28);
* legal review (OA-15);
* trade-mark registration (OA-05).

## 6. Schedule (dependency order, no dates promised)

1. **Gate B:** REAP approves the merge, the tag and image publication (OA-01, OA-07, OA-24).
2. **Gate C accounts:** domain and DNS (OA-09), VM provider (OA-10), managed PostgreSQL (OA-11), bucket (OA-12), IdP (OA-13), e-mail (OA-19), budget (OA-14).
3. **Provision staging** following [78](78-staging-setup-guide.md) and [80](80-dokploy-staging-package.md), deploying only a published image digest.
4. **Staging acceptance:**
   * run `scripts/verify-env.mjs`, `scripts/db-tls-assurance.mjs`, the container smoke and `scripts/rehearsal-checks.mjs` against staging;
   * run a backup and restore drill;
   * re-measure capacity on the real VM.
5. **Pilot production**, after pilot agreements (OA-15, OA-20).
