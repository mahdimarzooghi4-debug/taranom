# TRN-TECH-316 — Synthetic insurance dispute integration boundary

- **Status:** repository audit recorded; no live insurer workflow or decision approved.
- **Parent:** PR #298, branch `feat/core-completion-integration`.
- **Date:** 2026-12-11.
- **Related:** TRN-TECH-097/100/242/315; TRN-BIZ-048/049/050.

## Finding

The repository contains an internal pure domain trail, `SyntheticInsuranceDisputeTrail`, that accepts only synthetic references and unverified evidence. It replays the support intake and pinned synthetic bill evidence before recording a stage. Its own code states that it does not connect to an insurer or determine coverage, claim adjustment, invoice, wallet, settlement or refund.

The API surfaces reviewed in this audit expose member support requests and support-staff replies. They do not expose the insurance dispute trail. The operations readiness page also did not explain that the synthetic trail was domain-only; this package updates that page to make the boundary explicit.

## Current behavior

- Synthetic dispute stages exist as an internal domain capability and are covered by a dedicated test class.
- The reviewed member and operations support endpoints are separate generic support workflows.
- No insurer-specific HTTP route, persistence adapter, provider contract, credential, or provider decision is claimed by this package.
- The readiness panel now states that the synthetic trail is not connected to API, panel, notification or insurer, and lists the evidence needed before a real workflow.

## Safe next implementation boundary

Before any provider integration, collect and verify the evidence listed in TRN-TECH-315: the contracting party and current licence, provider API/schema and authentication requirements, data purpose and member consent, authoritative decision semantics, human appeal owner/timeline, and accounting reconciliation authority.

After those inputs exist, implement a provider-specific adapter and append-only case state with idempotent request references, member-scoped access, source evidence and audit history. Transport receipts must not be presented as coverage decisions. A dispute must not modify the invoice, wallet, credit, refund or settlement without a separate authoritative insurer decision and separately approved accounting correction.

If a synthetic demonstration UI is later requested, keep it visibly labelled as simulated, isolated from member records and operational insurer routes, and backed only by synthetic fixtures. Do not silently convert the domain trail into a production case workflow.

## Verification boundary

This change updates only readiness copy and this audit note. It adds no API, persistence, notification, provider call, financial mutation or medical data access. The existing CI workflows for PR #298 provide the verification gate; keep the PR Draft/Open/Unmerged and do not deploy.
