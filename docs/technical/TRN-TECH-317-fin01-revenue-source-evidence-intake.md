# TRN-TECH-317 — FIN-01 revenue-source evidence intake preflight

- **Status:** offline metadata validation only; no accounting schedule or financial authority is approved.
- **Parent:** TRN-TECH-315, FIN-01 implementation sequencing.
- **Purpose:** make the six-source evidence collection machine-checkable without putting source files, money, member records, secrets, or decisions in the public repository.

## Contract

The private JSON input identifies exactly the six `REV-01…REV-06` revenue sources. Each row is either:

- `NOT_RECEIVED` — no evidence metadata is supplied; or
- `RECEIVED_UNREVIEWED` — opaque references for an accountable owner, source evidence, realization event/date, currency/unit, share and recognition rules, uniqueness/deduplication/correction rules, and document version are present.

References are opaque identifiers only; the tool never follows them or reads their target. No amount, member/patient identifier, credential, balance, allocation, or raw document field is accepted. Duplicate JSON keys, unknown fields, unknown/duplicate source codes, invalid states, malformed dates/references, and oversized input fail closed.

## Result meaning

- `FINANCE_EVIDENCE_INCOMPLETE` lists missing source/field names.
- `COMPLETE_FOR_OWNER_REVIEW` means only that the required metadata fields are present.
- Both results keep `accounting_schedule_approved`, `wallet_balance_available`, `financial_execution_allowed`, `insurance_decision_allowed`, and `national_release_allowed` false.

This preflight does not authenticate evidence, verify accounting truth, set a revenue share, determine eligibility, calculate a wallet, freeze FIN-01, or replace the separate private-byte custody check. Owner/accounting review and the business/legal decisions in TRN-TECH-315 remain required.

## Verification

`tools/policy_checks/check_finance_evidence_intake.py` is offline and read-only. Its synthetic tests cover all six sources, missing fields, malformed references, duplicate keys, forbidden fields/states, and the unchanged deny flags. No genuine finance or health data is used.
