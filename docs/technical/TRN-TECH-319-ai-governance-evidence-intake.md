# TRN-TECH-319 — AI governance evidence intake preflight

- **Status:** offline metadata validation only; no real source, data right, protocol, evaluation, reviewer identity, approval, activation, or production inference verified.
- **Parent:** TRN-TECH-315, AI-01 through AI-04 sequencing.
- **Purpose:** make the required AI governance evidence pack machine-checkable without putting health data, credentials, dataset contents, or model bytes into Git.

## Evidence packs

The contract records five fixed packs as `NOT_RECEIVED` or `RECEIVED_UNREVIEWED`:

- **DATA:** source owner/provenance, legal basis, field eligibility, purpose-specific consent, withdrawal, deletion propagation, and retention.
- **CLINICAL:** intended use, clinical protocol, screening boundary, emergency warning, referral/escalation, incident handling, and accountable clinical owner.
- **RUNTIME:** exact model artifact, licence/IP review, model/runtime selection, internal runtime, security controls, monitoring, rollback, and supported version.
- **EVALUATION:** design and thresholds, independent validation, bias and safety review, and accountable clinical/technical owners.
- **REVIEW:** medical and technical committee roles, verified reviewer identity, conflict-of-interest and quorum rules, exact candidate-digest binding, and separate activation authority.

References are opaque and are never followed. The parser accepts metadata only and rejects data payloads, secrets, unknown fields, unsupported decision states, duplicate keys, and oversized input.

## Result meaning

- `AI_GOVERNANCE_EVIDENCE_INCOMPLETE` lists absent metadata fields.
- `COMPLETE_FOR_OWNER_REVIEW` means only that the reference fields are populated.
- Both results keep real-data training, candidate review readiness, joint approval, human activation, production inference, and national release false.

This does not validate the contents or truth of any evidence. Synthetic candidate cycles remain synthetic. No external AI service, member-facing inference route, automated promotion, medical diagnosis, or production activation is introduced. Human medical/technical approval for the exact artifact and a separate explicit human activation remain required.

## Verification

Synthetic unit tests cover missing and complete metadata, forbidden fields/states, malformed inputs, and unchanged deny flags. No clinical or member data, model artifacts, identities, or secrets are used.
