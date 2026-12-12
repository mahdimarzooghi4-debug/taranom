# TRN-TECH-315 — Finance, insurance and AI completion gates

- **Status:** implementation sequencing only; no new Business decision, financial authority, insurance connection, or model approval.
- **Parent:** PR #298, branch `feat/core-completion-integration`.
- **Related accepted policies:** TRN-BIZ-005/006/010/026/042/048/049 and TRN-BIZ-033/036/037/038/039.
- **Related implementation inventory:** TRN-TECH-097/100/242/300/301/303/305/309/310/312.

This package converts the accepted product direction and current repository inventory into executable work packages. It distinguishes rules already approved from inputs still required before real money, insurer decisions, member health data or operational AI can be enabled.

## 1. Finance and member wallet

### Accepted product rules

- One personal, non-cashable treatment wallet per member, funded from the unified six-source model without double-counting the former three-fund illustration (TRN-BIZ-005).
- Accrual begins from the effective membership event; spendability begins only after **90 full 24-hour periods** (TRN-BIZ-006/015).
- The allocatable share is divided equally among members who meet the approved eligibility definition (TRN-BIZ-026).
- For eligible treatment costs, apply base insurance and then supplemental insurance first; the wallet may cover only the remaining eligible cost and only up to the member's spendable balance. Payment is direct to a licensed contracted provider. Any remaining amount belongs to the member under the accepted business rule (TRN-BIZ-010/048).
- An insurance dispute alone never changes or consumes wallet credit. Corrections require a verified authoritative insurer decision and separately governed accounting evidence (TRN-BIZ-049).

### Existing implementation

- Synthetic equal-allocation reconciliation validates a supplied hypothetical proposal; it does not calculate shares, determine eligible members, create a balance or post a credit (TRN-TECH-300).
- The operations console presents six finance sources and their unknown amounts; no live member-credit read API or wallet ledger exists (TRN-TECH-301/312).

### Inputs still required for operational finance

1. Reconcile the six revenue sources with the historic three-fund arithmetic, identifying source event, accounting owner, realization date, currency/unit, duplicate-event treatment and correction lineage (TRN-DEC-021/022).
2. Approve the fixed allocatable share for each source and the versioned recognition period. The source documents contain examples but do not constitute a current signed allocation schedule.
3. Identify the authoritative membership activation event and owner. TRN-BIZ-006 defines 90 full days but not the production source/event that starts the timer (TRN-DEC-030).
4. Approve eligibility cohort snapshots, join/leave/nonrenewal and delayed-credit attribution rules, plus any residual/minor-unit handling.
5. Identify lawful funds custodian, actual backing/reserve evidence, payment licence boundaries, contracted providers, settlement evidence, reconciliation and correction authority (TRN-BIZ-042, TRN-DEC-023/047).
6. Confirm the currency and authoritative amount representation used across provider invoices, insurer responses and wallet records.

### Implementation sequence after inputs are approved

- **FIN-01 — Source reconciliation:** freeze and hash a versioned six-source accounting schedule and source-event mapping; deny duplicate or unsupported events.
- **FIN-02 — Wallet journal:** append-only member-scoped journal with provenance, idempotency, exact source lineage and 90-day spendability derived only from the authoritative membership event. No negative balance or cash redemption.
- **FIN-03 — Provider settlement:** only after provider licence, contract, invoice and lawful payer authority are verified; settle directly to the contracted provider, never to the member.
- Do not expose a computed wallet balance, credit, spendable amount or payment capability before FIN-01/02 inputs exist.

## 2. Insurance and claim coordination

### Accepted product rules

- Use the approved hybrid strategy: direct insurer integrations where authorized and contracted, otherwise licensed intermediaries. The insurer or legally authorized body retains coverage, eligibility, claim and correction decisions (TRN-BIZ-048).
- Taranom may coordinate a unified member request and status trail. A dispute or correction request cannot itself change coverage, invoice, wallet balance, refund or settlement (TRN-BIZ-049).

### Existing implementation

- Synthetic cost/support handoffs and timelines are isolated test-only flows.
- The insurer relay accepts only test references and injected fake transport; it is opaque byte pass-through, has no live route, HTTP client, credentials or provider schema, and does not infer a business decision (TRN-TECH-097/100/242).

### Inputs still required before a live connector

1. Named insurer or intermediary, legal contracting entity, current licence evidence and responsibility matrix.
2. Provider API specification: authentication/signing, endpoints, request/response schema, correlation/idempotency behavior, errors, revocation, rate limits and sandbox.
3. Written authority and purpose for each field exchanged, member-consent language/version, retention, withdrawal, audit and breach handling.
4. Authoritative evidence semantics for eligibility, base/supplemental order, claim receipt, decision, correction, invoice and settlement.
5. Human escalation owner and provider-defined appeal timelines. No SLA or deadline is assumed in the current Business decisions.
6. Reconciliation and ledger correction procedure after an authoritative claim change. No automatic adjustment, clawback or wallet debit is permitted before this is approved.

### Implementation sequence after inputs are approved

- **INS-01 — Provider contract adapter:** provider-specific, allowlisted typed endpoints; secrets from managed configuration; strict timeout, size, signature and schema checks.
- **INS-02 — Claim coordination:** member-scoped append-only request, handoff and response references with clear states such as registered, sent, awaiting-authoritative-decision and decision-recorded. A state may advance only with its required source evidence.
- **INS-03 — Financial reconciliation:** separately record an authoritative decision and an approved accounting correction; never infer coverage from transport status or free-form notes.

## 3. Internal AI and candidate governance

### Accepted product rules

- Runtime and ownership are internal to Taranom; external AI services are not used in product execution (TRN-BIZ-037).
- Member-facing AI is non-diagnostic screening/priority support. Diagnosis and treatment remain with a licensed clinician (TRN-BIZ-033). Emergency warnings and parallel referral remain human-governed per TRN-BIZ-034.
- Training may start automatically only with data that is eligible, lawfully usable and covered by independent, current purpose-specific consent. Dataset/model creation produces a candidate only (TRN-BIZ-036/039).
- Any production candidate requires two distinct gates: joint medical/technical approval for the exact artifact, followed by separate explicit activation by an identified authorized human (TRN-BIZ-038).

### Existing implementation

- The internal Python registry, deterministic synthetic dataset builder, atomic synthetic training cycle, evaluation evidence and candidate review packet/claim sequence are implemented.
- Current sources and actor references are synthetic and unverified. Metrics do not establish clinical validity, legal data rights, committee membership or approval (TRN-TECH-303/305/309/310).
- There is no verified live dataset, model/runtime selection record, production inference route or activation path.

### Inputs still required before real-data training or use

1. Approved intended-use statement and clinical protocol, including screening boundaries, emergency wording, escalation team and incident handling.
2. Model and internal runtime selection with licence/IP review, security/runtime controls, monitoring, rollback and supported versions.
3. Data source owners, provenance, legal basis, field-level eligibility and independent consent form/version, withdrawal/deletion propagation and retention.
4. Evaluation design and thresholds approved by accountable clinical and technical owners; independent validation evidence and bias/safety review.
5. Named committee roles, verified reviewer identities, conflict-of-interest controls, quorum/decision evidence and separate activation authority.
6. Candidate-specific signed evidence linking the exact model artifact, dataset snapshot, evaluation results, protocol and decision sequence.

### Implementation sequence after inputs are approved

- **AI-01 — Consent and source eligibility:** persist versioned purpose-specific consent/provenance and fail closed on missing, withdrawn or mismatched evidence.
- **AI-02 — Real-data pipeline:** add only the source adapters and transformations explicitly approved by the source owners; preserve immutable dataset and training lineage.
- **AI-03 — Evaluation and review:** bind protocol-specific independent results and verified human decisions to the exact candidate digest.
- **AI-04 — Activation:** only after both required human gates; keep inference unavailable otherwise. No automated promotion.

## Immediate execution order

1. Resolve **FIN-01 inputs** first because wallet, insurance share calculations and settlement all depend on the same six-source accounting contract.
2. Collect the **INS-01 provider pack** in parallel; the current pass-through seam is ready for provider-specific implementation once its schema and rights are supplied.
3. Collect the **AI-01/AI-02 governance pack** in parallel; keep synthetic candidate cycles isolated until real-source consent and evaluation conditions are verified.
4. After each source pack arrives, implement the corresponding API, storage and end-to-end member/admin flow as a separate reviewable package; keep operational mutations denied until their authority evidence is in place.

## Release boundary

This document does not approve provider contracts, rates, membership eligibility, data rights, clinical protocols, committee identities or Production. It adds no live wallet balance, insurance decision, member health access, model inference, credit posting or payment. PR #298 remains Draft/Open; no merge or deployment.
