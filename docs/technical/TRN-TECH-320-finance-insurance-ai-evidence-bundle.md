# TRN-TECH-320 — FIN/INS/AI evidence bundle preflight

- **Status:** offline metadata summary only; no source evidence, legal/accounting truth, licence, consent, clinical safety, human review, or production readiness verified.
- **Related contracts:** TRN-TECH-317 (FIN-01), TRN-TECH-318 (INS-01), TRN-TECH-319 (AI-01…AI-04).
- **Purpose:** provide one deterministic report across the three independent evidence-intake contracts.

## Behavior

The CLI reads the three JSON manifests through their existing bounded validators. It reports only each lane's status and missing-field counts. It does not echo package references, follow document references, or read document contents.

A combined status of `COMPLETE_FOR_OWNER_REVIEW_ONLY` means only that all required metadata fields are populated. It does not mean evidence is authentic, current, lawful, approved, or sufficient. A human owner review must still occur.

## Denied effects

Every report sets accounting approval, wallet balance, financial execution, provider-licence verification, consent verification, live insurer connection, insurance decision, wallet adjustment, payment, real-data training, candidate review, joint medical/technical approval, human activation, production inference, and national release to false. The report itself cannot change these values.

## Verification

Synthetic tests cover the all-missing case, per-lane counts, fail-closed contract mismatch, reference non-disclosure, and closed operational flags. No private finance, provider, member, clinical, dataset, model, or credential data is used.
