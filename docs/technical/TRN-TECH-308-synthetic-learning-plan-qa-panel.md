# TRN-TECH-308 — Synthetic learning plan QA panel (Sprint 287 candidate)

Parent 74cc01ce311537fb828a1704e31d3a80384ec8ce; exact-parent full regression 14/14 and Figma integration 2/2 succeeded. Technical self-review COMMENTED #6296808303; not independent approval.

## Implementation
- Existing opt-in loopback QA HTTP server exposes POST /internal/ai-test/v1/learning-plans and /learning-plan-ticks; delegates directly to existing versioned configure and tick operations. Same exact schema, local authority fence, bounded body, no-store and fail-closed behavior; no production route.
- Persian lab reads current plan projection from inventory. Explicitly configure a new enabled or disabled revision of one named test fixture (test:qa-learning-plan, test:qa-learning-model). Every revision replaces the complete fixed fixture template, including selected sources and sample values, not an arbitrary policy editor. Other plans are displayed read-only. Plan setup does not run training. No real admin identity or authorization.
- Tick supplies only tenant, plan and observed current revision. Backend determines work identity and reuses a completed cycle instead of refitting. UI validates exact plan metadata and all denial flags, deterministic derived cycle references, and reconciles the receipt with independent inventory read. Stale revision, disabled plan, retired source, conflicting receipt and unconfirmed response fail closed; manual reread only, no automatic replay.
- Strict learning-plan projection validation rejects invalid/duplicate rows and positive real authority flags; existing cycle lineage validation remains. Model version and evaluation appear in existing inventory; no new model family or model approval.
- Two HTTP tests and three browser scenarios cover versioning, tick and no-refit replay, disable, stale revision, wrong scope, retirement, authority denial, lost committed acknowledgement and forged inventory. Test-only scope remains local, synthetic and ephemeral; no Stage/Production or shared server exposure.

## Limits
TRN-BIZ-036/037/038/039 and TRN-DEC-042/044/045 remain operative. This is not a real admin panel, scheduler, approved data eligibility policy, production model registry, candidate approval, or clinical runtime. The user can execute a fixture tick, not configure a real automatic cadence. No committee or human activation authority invented. Visual parity with Figma has not been verified. Exact-head CI and review pending; no merge, Stage, formal QA, release or production.
