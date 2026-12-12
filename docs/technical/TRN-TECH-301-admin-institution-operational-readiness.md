# TRN-TECH-301 — Admin and support-institution operational readiness surfaces (Sprint 279 candidate)

Parent 8082dd76dc39c88848ab33a5140a9235ab1b1f03, PR #298; exact-parent CI full regression 14/14 and Figma integration 2/2 succeeded. Technical self-review COMMENTED #6284456053; not independent approval.

## Implementation
- Preserve existing authenticated SupportDesk, AdminCenters and AdminManagerRequests. Replace all other admin and all institution sample records, statistics, amounts, input forms, inferred identity and status dots with explicit unknown/unavailable and descriptive readiness dependencies. Unknown routes no longer implicitly mount the first page (including the private support queue).
- Existing RTL shell/navigation and route paths remain; related links do not grant any authority. No calls to private APIs or storage introduced by disconnected views. No real institution identity, scope, user grants or case access inferred from URL or browser state.
- Financial page lists exactly REV-01 through REV-06, in TRN-BUS-005 / TRN-BIZ-004/025 order, all amounts unknown. Subscription remains a component of direct income, not a seventh stream. Fund page distinguishes four conceptual fund names from the single member wallet. No fund balance, accounting ownership, rates or transactions invented.
- Institution pages cover case, beneficiary, program, registration, budget, payment, transaction, reporting, two support sources, profile and user management. State remains unknown; no personal/health information collection or financial mutation. TRN-BIZ-029/035/042 preserved.
- Three browser scenarios cover the finance table, admin fallback/unknown route, all institution routes including hostile URL hints, no API or storage activity, and mobile overflow. Use existing browser test file; no weakening of tests. Visual layout reuses prior shell, not verified Figma parity.

## Operational financial dependency register (not new approved contracts)
| Required input | Existing decision | Needed before coding the operational behavior |
|---|---|---|
| Per-source fixed share and recognition basis | TRN-DEC-021, TRN-BIZ-027 | approved mapping of each source, authoritative realized revenue and period; reconcile TRN-BUS-005 inconsistencies |
| Distinct origin and accounting | TRN-DEC-022 | source identities, event lineage, adjustments and treatment of member fund return vs operator income |
| Backing and lawful custody | TRN-DEC-023/047, TRN-BIZ-042 | verified licensed operator/custodian, actual contracts, accounting and reserve/settlement evidence |
| Cohort and attribution | TRN-DEC-039, TRN-BIZ-026/012/013/014 | authoritative membership activation/history, exact eligible population and attribution periods, corrections |
| Precision and residual handling | TRN-DEC-021, TRN-BIZ-005 | approved unit/precision, rounding and residual disposition |
| Provider payment | TRN-BIZ-008/009/010/011/042 | verified contracted provider, lawful invoice/insurance evidence, available backed balance, direct settlement authority |
| Institutional scope and payments | TRN-BIZ-029/035/042 | canonical legal organization, current scoped grants, lawful case relationship, payer obligations and financial source authority |

Existing synthetic reconciliation is not an authoritative revenue, eligibility, or approval source. Operational financial engine remains blocked by explicit TRN-BIZ-005 contract gate. This sprint adds no accounting rules, backend mutation, actual fund/credit/insurance or support institution integration. Exact-head CI and review pending. Keep PR Draft/Open; no merge, Stage, formal QA Gate, release or production.
