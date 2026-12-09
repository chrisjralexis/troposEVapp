# Owner action register

Actions that only the owner (REAP) can take or approve. This is the single register: OA-01 to OA-23 were raised in C.8, OA-24 to OA-31 in C.9.0, and OA-32 onwards in C.9.1. **None of them has been done**: the software work never takes these steps on the owner's behalf.

The order to take them in is in the [dependency-based roadmap](../89-roadmap-c9-to-e.md). The plain-language hosting steps are in the [owner's guide](../90-owner-domain-and-hosting-guide.md).

| Id | Action | Why | Blocks | Suggested by |
|---|---|---|---|---|
| OA-01 | Approve the consolidation strategy ([79 §3](../79-release-manifest-and-consolidation.md#3-consolidation-and-merge-strategy-recommended)) | Merging into `main` | Release 1.0 | Start of C.9 |
| OA-02 | Approve closing stacked PRs #1–#25 after the merge (branches kept) | Housekeeping | — | After OA-01 |
| OA-03 | Decide repository visibility (recommend private) and enable secret scanning, push protection, Dependabot, private vulnerability reporting | Public repository exposure ([79 §8](../79-release-manifest-and-consolidation.md#8-public-repository-implications-and-governance)) | Commercial pilots | Before any pilot |
| OA-04 | Choose a licence or a proprietary notice | No licence today | Public release | Before C.9 |
| OA-05 | Trade-mark search and registration decision for "Tropos" | IP protection | Website, marketing | C.9 |
| OA-06 | Apply branch protection and required checks ([79 §5](../79-release-manifest-and-consolidation.md#5-required-checks-and-branch-protection-proposed-settings)) | Integration cannot read or set it | Release process | With OA-01 |
| OA-07 | Approve semantic versioning and tag `v1.0.0-rc.1` | Immutable release | Staging deploy | After OA-01 |
| OA-08 | Create GitHub Environments `staging` and `production` with reviewers | Manual deploys only | Deploys | C.9 |
| OA-09 | Choose and register the domain; choose the DNS provider | Hosts ([81](../81-domains-dns-and-website.md)) | Staging | C.9 |
| OA-10 | Choose the hosting provider and server for Dokploy | [80](../80-dokploy-staging-package.md) | Staging | C.9 |
| OA-11 | Choose the managed PostgreSQL provider; run `deploy/managed-db-setup.sql` | RLS-safe roles | Staging | C.9 |
| OA-12 | Choose object storage (private bucket, versioning) | Documents | Staging | C.9 |
| OA-13 | Choose the identity provider (OIDC, MFA) and register redirect URIs | Sign-in | Staging | C.9 |
| OA-14 | Approve the staging budget (C.9.1 reference scenario ≈ USD 93 per month, infrastructure only, [93 §4](../93-infrastructure-schedule-and-budget.md)) | Cost | Staging | C.9 |
| OA-15 | Counsel review: pilot agreement, privacy notice, terms, data consent wording | Legal | Live Energy pilot, website | C.9A |
| OA-16 | Decide whether to approve an AI pilot budget (illustrative USD 25–50 per month) and which provider | AI is off | AI pilot | C.10 |
| OA-17 | Name the AI governance lead ([84](../84-ai-governance.md)) | Approvals | AI features | C.10 |
| OA-18 | Approve prices and the billing approach ([88](../88-commercial-guide-and-cost-model.md)) | No prices are set | Paid customers | C.11 |
| OA-19 | Choose the transactional e-mail provider and sending domain (DEC-C6-01) | E-mail off | Invitations by e-mail | C.9 |
| OA-20 | Select pilot Energy clients and obtain Huawei northbound access ([87](../87-live-energy-pilot-package.md)) | Live data | Live Energy pilot | C.9A |
| OA-21 | Commission an independent penetration test ([security report §5](c8-security-disclosure-assurance.md#5-penetration-test-scope-and-checklist-for-an-independent-tester)) | Independent assurance | Production | Before production |
| OA-22 | Approve a disclosure methodology and thresholds with a statistics authority (DEC-C5-01) | Institutional reporting | Cross-product reporting | D |
| OA-23 | Decide on drone inspection services (licensed operator, permissions) ([86](../86-uav-and-digital-twin-roadmap.md)) | UAV roadmap | U1 | After commissioning |
| OA-24 | Approve the image publication workflow (C.9.1: actions now pinned to reviewed SHAs, scanner pinned by digest, dry run by default): create the `release` environment with reviewers, keep the GHCR package private ([79 §7](../79-release-manifest-and-consolidation.md)) | Immutable, scanned images (C9-DEP-04) | Staging deploy from a registry | With OA-07 |
| OA-25 | Approve CODEOWNERS (proposed in [79](../79-release-manifest-and-consolidation.md)) and name the reviewers for `deploy/`, `database/migrations/`, security and AI code | Review of sensitive changes | Branch protection | With OA-06 |
| OA-26 | Decide on publishing the corporate website: approved text (counsel), domain, `SITE_PUBLISH=yes` build, enquiry route (none today) | Website is built not for publication | Public presence | After OA-09, OA-15 |
| OA-27 | Name the incident owner and deputy, the alert destination and out-of-hours contact ([90](../90-owner-domain-and-hosting-guide.md#incident-response-minimum-before-any-pilot)) | Incident response | Any pilot | Before staging acceptance |
| OA-28 | Commission a manual accessibility review (screen reader, keyboard only) of the pilot screens (C9-A11Y-01) | Automated checks are not conformance | Pilot sign-off | Before pilot |
| OA-29 | If the pilot portfolio includes Solis, Sungrow, Growatt or Sigenergy equipment, obtain the vendor's official API documentation and account terms | These integrations are only planned | Those sites in a live pilot | C.9A |
| OA-30 | Validate the commercial scenario assumptions ([88](../88-commercial-guide-and-cost-model.md)) with REAP's own cost data, kept **outside** the public repository | Planning figures only | Pricing decision (OA-18) | Before OA-18 |
| OA-31 | Record approval (or refusal) to switch on the Anthropic adapter for a named pilot: model, monthly budget, data classes; then set `AI_EXTERNAL_APPROVED=yes` only in that environment | Adapter built, off | AI pilot | With OA-16, OA-17 |
| OA-32 | Decide on the 9 unfixed OS findings: approve time-limited exceptions (option A) or require the base-image change first (option B) ([proposal](../security/c9.1-vulnerability-exception-proposal.md)) | The release dry run blocks on them (SEC-C91-01) | Publishing any release image | With OA-07, OA-24 |
| OA-33 | Run Tropos on a **dedicated** Dokploy host (no other projects on its Docker network) | Forged forwarding headers from neighbouring containers (C91-DEP-06) | Staging acceptance | With OA-10 |
| OA-34 | Approve the e-mail DNS records (SPF, DKIM, DMARC) and the single test invitation to a REAP mailbox ([94 §5](../94-identity-and-email-activation.md)) | No live e-mail without approval | E-mail invitations | With OA-19 |

## Prioritised checklist (C.9.1)

The checklist gives no prices: the costs are in [93](../93-infrastructure-schedule-and-budget.md). The step-by-step execution guide is in [phase-c9.1-report.md §6](phase-c9.1-report.md).

| Priority | Actions | Unblocks |
|---|---|---|
| **1. Immediate (Gate B)** | OA-01 approve the exact merge of PR #26 · OA-07 tag `v1.0.0-rc.1` · OA-32 vulnerability decision · OA-24 image publication · OA-03 repository visibility and scanning · OA-06, OA-25 branch protection and CODEOWNERS · OA-02 close superseded PRs | An immutable, scanned image that staging can run |
| **2. Before staging (Gate C)** | OA-09 domain and DNS · OA-10, OA-33 VM provider and a dedicated Dokploy host · OA-11 managed PostgreSQL · OA-12 bucket · OA-13 identity provider · OA-14 budget · OA-27 incident owner · OA-08 GitHub environments | Staging deployment and acceptance |
| **3. Before any pilot** | OA-15 counsel review · OA-19, OA-34 e-mail · OA-20 pilot clients and Huawei access · OA-28 manual accessibility review · OA-29 other vendors' documentation (if needed) | Live Energy pilot (C.9A) |
| **4. Before commercial use** | OA-04 licence · OA-05 trade mark · OA-18, OA-30 pricing · OA-21 penetration test · OA-26 website publication | Paid customers and production |
| **5. Can wait** | OA-16, OA-17, OA-31 AI pilot · OA-22 disclosure methodology · OA-23 drones | C.10, Phase D |
