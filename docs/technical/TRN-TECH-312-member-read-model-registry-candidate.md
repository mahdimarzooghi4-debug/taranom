# TRN-TECH-312 — Member read-model registry (candidate)

- **Recorded:** 2026-12-11
- **Status:** implementation inventory for refinement; not an approval to expose additional member data.
- **Related:** TRN-TECH-012 (session and governed-read boundary), TRN-TECH-293/294 (membership preparation), TRN-TECH-311 (session recovery host bridge).

## Purpose

Record the member-facing routes that exist today, the exact API surface that backs them, and the authority still required before a UI may present data as an official member, clinical, financial, or coverage fact. This inventory helps the next backend package target an owned contract instead of adding a speculative endpoint.

The OIDC recovery banner and the existing bearer-token client are transport behavior only. They do not prove member identity, proofing, activation, consent, coverage, or entitlement.

## Current route-to-source inventory

| Member view | Current API/source in this repository | What the current response may establish | Still unavailable |
|---|---|---|---|
| Account and personal information | `GET/PUT /api/v1/me/profile`; Postgres profile keyed by validated issuer and subject | Member-entered profile fields and revision history for that authenticated subject | Legal identity proofing, authoritative national identity, account-to-member/tenant linkage |
| Membership preparation | `GET/POST /api/v1/me/membership-preparation`; owner-scoped, revision-pinned receipt | That the same authenticated subject recorded an intent against a specific profile revision | Official membership status, fee/payer verification, activation event, waiting-period start, credit |
| Group drafts and invitations | `/api/v1/me/group-invitation-drafts`, `/api/v1/me/group-invitations`, invitation history/activity routes | Owner's own draft and invitation workflow state | A recipient's verified identity, family/legal relationship, membership or care entitlement |
| Appointments | `/api/v1/me/appointment-scopes`, `/api/v1/me/appointments`, `/api/v1/me/available-appointment-centers`; member/center appointment routes | Current appointment and scheduling records returned by the API's authenticated access checks | Nationwide licensed provider registry, insurer eligibility, clinical recommendation, treatment completion |
| Member support | `GET/POST /api/v1/me/support-requests`; internal support reply/read workflow | The authenticated member's own support request and recorded reply | Independent legally authorized complaint adjudication or clinical/insurance decision |
| Notifications | `GET /api/v1/me/notifications` and member-owned read command | Notifications returned for the authenticated subject | Proof that an underlying clinical, financial, membership, or insurer event is authoritative unless its source contract says so |
| Credit and wallet | No real member-credit read API | Nothing | Backed noncashable ledger, allocation formula, provider settlement and reconciliation authority |
| Consent and data sharing | No real member consent/read-sharing API | Synthetic consent evidence only | Lawful purpose-specific consent, withdrawal and rights enforcement |
| Care coordination and clinical records | No member-authorized clinical record read API | Synthetic or disconnected explanatory content only | Licensed clinical source, consent, treatment team authority, provenance and revocation enforcement |
| Prescriptions | No authorized prescription source API | Nothing | Issuer and pharmacy/provider contract, member linkage, authenticity and current status |
| Insurance, billing and estimates | No authoritative insurer entitlement, settlement, or invoice read API | Nonbinding synthetic evidence only | Contracted insurer/provider sources, official invoice provenance and authorized settlement |
| Prevention and education | No approved live content/participation source | Explanatory UI only | Qualified content owner, reviewed materials, member choice and lawful data-use terms |

The UI may contain routes for views in the last six rows, but route presence is not source availability. Missing data must remain `NOT_CONNECTED`, `SOURCE_UNAVAILABLE`, or `UNKNOWN / STALE` as appropriate; it must never fall back to a sample value or imply `AVAILABLE`.

## Read contract required before a new integration

For each new member read model, its accountable .NET owner must approve:

1. Stable DTO schema and field-level source/provenance, including source version and observation time.
2. Subject, member, tenant, purpose, consent and scope rules enforced by the server.
3. Pagination and freshness semantics; stale or missing source behavior.
4. Redaction and audit requirements for authentication errors and denied reads.
5. Exact negative cases for changed IDs, cross-member/tenant access, revoked permission, stale source, and withdrawn consent where applicable.

The browser may request only the self or resource reference required by the route; it cannot choose the effective member, tenant, role, purpose, or consent. No generic proxy endpoint is permitted.

## Prioritized next backend packages

1. **Identity/session host wiring:** connect the approved host bridge to the actual host implementation; retain separate proofing and membership-activation authorities.
2. **Owned clinical read contract:** only after the clinical source owner, lawful purpose, and permission model are accepted; until then keep clinical views disconnected.
3. **Financial and insurer contracts:** only after their authoritative ledger/provider owners and rules are accepted.

A read-model contract can be refined in parallel with external evidence collection. It does not authorize real data access or production admission.

## Current change boundary

- This document records existing routes; it adds no endpoint, source, permission, or member data.
- TRN-CAP-01-02 and TRN-CAP-13-03 remain without real-integration evidence.
- PR #298 remains development-only, draft, open and unmerged.
- No Stage, formal QA admission, Release, or Production is authorized.
