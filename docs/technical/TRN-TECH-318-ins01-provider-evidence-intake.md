# TRN-TECH-318 — INS-01 provider evidence intake preflight

- **Status:** offline metadata validation only; no provider, licence, consent, API, or insurance decision verified.
- **Parent:** TRN-TECH-315, INS-01 implementation sequencing; TRN-TECH-316 synthetic boundary.
- **Purpose:** make the insurance provider pack machine-checkable without putting credentials, member data, claim content, or source documents in Git.

## Contract

The private manifest records one provider pack as `NOT_RECEIVED` or `RECEIVED_UNREVIEWED`. A received pack must contain opaque references for:

- provider legal identity, licence evidence, and responsibility matrix;
- API specification and sandbox, authentication/signing, typed request/response schemas, correlation/idempotency, errors, revocation, and rate limits;
- field-purpose matrix, consent version, retention, withdrawal, audit, and breach handling;
- authoritative decision semantics, human appeal owner/timeline, and separate financial reconciliation/correction authority.

The parser accepts metadata only. It never follows references or reads documents. It rejects secrets, claim/member fields, decision states, unknown fields, duplicate JSON keys, malformed references, and oversized input.

## Result meaning and denied actions

- `INSURANCE_EVIDENCE_INCOMPLETE` identifies missing metadata fields only.
- `COMPLETE_FOR_OWNER_REVIEW` means the fields are present; it does not establish that a provider or licence is authentic or current.
- Both states keep provider-licence verification, consent verification, live connection, insurer decisions, wallet adjustments, payment, and national release false.

This does not implement a provider adapter or case workflow. Taranom's synthetic dispute trail remains isolated from member records and real insurer routes. A transport receipt is never coverage evidence. Any financial correction still needs a separate authoritative insurer decision and separately approved accounting evidence.

## Verification

The synthetic unit tests cover empty and complete metadata, absent/malformed references, rejected authority/secret fields, and duplicate JSON keys. No real provider, member, or claim data is used.
