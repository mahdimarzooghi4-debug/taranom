# TRN-TECH-310 — Synthetic candidate review-claim sequence (Sprint 289)

## Implementation
- Adds an append-only, per-packet review-claim history to the loopback, ephemeral AI QA registry. The candidate packet remains the first stage; the only additional stages are a claimed joint medical/technical packet and a separately claimed final-human packet.
- Every claim binds to the same packet, candidate, dataset and artifact lineage. Joint actors must be distinct; the final claimed actor must differ from both. The order is enforced with expected revisions, idempotent requests, conflict rejection and history-digest validation.
- The panel exposes only explicitly labeled test claims using test refs. It reconciles the command result with a fresh inventory read and displays the history as unverified.
- Two HTTP tests cover stage ordering, persistence/replay, inventory reconciliation, actor separation and denial of forged decisions.

## Limits
Actor refs are unverified labels, not people or permissions. A recorded packet is not a committee, vote, clinical assessment, final approval or model activation. All verification/approval/production flags remain false. No actual evidence, identity provider, reviewer authority, release route, schedule, Stage or Production integration is introduced. PR #298 remains Draft/Open; no merge or deployment.
