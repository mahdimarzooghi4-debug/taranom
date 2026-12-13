# Sprint 289 — FIN-01 revenue-source evidence intake preflight

## Goal
Turn the six-source evidence checklist in TRN-TECH-315 and the finance section of the evidence-intake sheet into a bounded, machine-checked collection contract.

## Delivered
- Add an offline parser for the six fixed REV-01…REV-06 source codes.
- Require owner/evidence/event references, realization date, currency/unit, source-specific share and recognition rule references, duplicate/correction rule references, and a document version before a row is complete for review.
- Report missing rows and field names without echoing evidence references.
- Reject extra fields, duplicate JSON keys, unknown sources, unsupported decision states, malformed references/dates, and oversized input.
- Keep accounting approval, wallet balance, payment/insurance authority and national release explicitly denied.
- Add unit tests and TRN-TECH-317 documentation.

## Limits
This is an intake preflight, not source authentication, legal/accounting review, rate approval, membership eligibility, wallet ledger, insurance integration, or settlement. The tool does not read private evidence bytes; use the existing private external-evidence custody checker separately. No genuine or synthetic monetary amount is generated.
