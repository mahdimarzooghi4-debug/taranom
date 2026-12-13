# TRN-TECH-305 — Atomic synthetic AI training-cycle coordinator (Sprint 283 candidate)

Parent a31606984b0d5938ec36f8e357b41cc3badb70f0, PR #298; exact-parent full regression 14/14 and Figma integration 2/2 succeeded. Sprint 282 technical self-review COMMENTED #6285204953; not independent approval.

## Implementation
- Extracted transaction-scoped Dataset Builder, shadow trainer and benchmark functions so a caller can compose all stages without nested commits.
- Added one explicit run-cycle command that executes provenance-pinned Dataset construction, model-version/shadow artifact creation, and independent held-out benchmark in one SQLite BEGIN IMMEDIATE transaction. Any failure in any stage rolls back all new stage records and the cycle receipt.
- Derives the training dataset reference from the actual builder result and the benchmark training reference from the actual training request; caller cannot substitute another dataset/model lineage.
- Stores an immutable cycle receipt binding request fingerprint, dataset manifest/build receipt, training/model/version/artifact, benchmark evidence and recomputed diagnostic metrics. The input fingerprint ignores only the changing provenance-head pin, allowing a caller to refresh the head while preserving idempotent logical request identity; the builder still checks the current head and rejects retired sources.
- Replay re-runs and verifies each stage under the same transaction, then verifies the immutable cycle receipt. Conflicting request reuse, cross-tenant inputs, mismatched source partitions, changed evidence or altered receipts fail closed. Concurrent duplicate submissions serialize through SQLite immediate transactions.
- Inventory reads revalidate the cycle receipt and cross-stage lineage. Historical cycles remain visible after source retirement, while any new run/replay against retired sources is blocked.
- CLI adds run-cycle; no HTTP endpoint, scheduler, background worker, automatic cadence or implicit trigger was introduced.
- Twelve tests cover the full end-to-end synthetic cycle, exact replay, refreshed provenance head, concurrent replay, conflicting request, tenant/schema denial, retirement semantics, immutable/corrupt receipt, CLI restart replay, and atomic rollback when Dataset receipt persistence or training fails (in addition to the held-out benchmark failure rollback).

## Authority and limitations
The created model version is only a synthetic offline shadow-candidate record (UNVERIFIED_OFFLINE / SYNTHETIC_SHADOW_ONLY); this is not a production Candidate, supported inference runtime, clinical model or candidate approval. No winner, threshold, medical validity, consent or rights verification is asserted. training_allowed, candidate_approved, clinical_evaluation, winner_selected and production_allowed remain false. All data refs are test: fixtures, SQLite is restricted to ephemeral temp storage and TARANOM_AI_OFFLINE_TEST_ONLY=CI_EPHEMERAL_ONLY.

TRN-BIZ-036/037/038/039 and TRN-DEC-042/044/045 remain operative. Real-data eligibility, durable consent/withdrawal semantics, source-rights verification, quality policy, model/runtime selection, schedule/trigger, committee identity and approval, clinical evaluation and authorized human activation remain open. No real member/health data, scheduler, production persistence, external AI API, Stage, formal QA, release or production use. Exact-head CI and review pending. Keep PR Draft/Open; no merge or deployment.
