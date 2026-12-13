# TRN-TECH-300 — Synthetic equal-allocation proposal reconciliation (Sprint 278 candidate)

Parent d088e0f9b912f39d8e4b928eea91bded1f976474, PR #298; exact-parent CI full regression 14/14 and Figma integration 2/2 succeeded. Technical self-review COMMENTED #6284285317; not independent approval.

## Business boundary
TRN-BIZ-004/005/025/026/027/042 establish six revenue sources, subscription as a component of the sixth, one wallet per member, equal allocation of the duly defined share to eligible members, fixed-share principle and licensed financial responsibility. TRN-BIZ-005 explicitly blocks coding an operational allocation engine until financial/legal gates are met. TRN-BUS-005 distinguishes fund return, operating income, principal and wallet credit, with unresolved source arithmetic. TRN-TECH-061 maps synthetic source evidence. No universal rate, accounting basis, entitlement period, actual eligible cohort, currency/unit, rounding rule or backing can be inferred.

## Implemented technical slice
Internal pure `SyntheticEqualAllocationReconciliation.Inspect` is a test-only verifier of an externally supplied hypothetical proposal, not an allocation calculator or financial engine.
- Accept bounded test: markers only, including tenant/operator/period, policy evidence, cohort evidence and abstract integer quantum. All are untrusted fixtures, not signed records.
- Reuse the six-source evidence map; reject invalid or incomplete claims and unresolved duplicate underlying events even across streams/revisions. Membership subscriptions remain a component only of DirectTaranomIncome.
- Bind exactly one explicit proposed contribution to each claim ID; reject duplicates, unknown IDs, negatives and missing amounts. Explicit fixture zero is distinct from missing.
- Require a nonempty supplied hypothetical cohort and exactly one proposed row per member; reject duplicates, extra/missing members, negatives and missing amounts. The verifier never decides eligibility or infers membership from this list.
- Verify identical proposed amounts for every row and exact conservation using BigInteger sums of supplied long-valued abstract fixture quanta. No division, percentage, rounding, residue assignment, or computed member amount. Under/over-allocation are technical discrepancies against this proposed full-distribution packet, not a financial decision or a policy about permissible reserve/remainders.
- Only a structurally consistent packet receives a deterministic SHA-256 checksum binding scope, policy/cohort/quantum markers, all origin claims and checks, amounts and exact cohort. Sort by ID/ref for order invariance. This is not a signature, approval or authorization; no actual values or member identities returned. All recognition, eligibility, authorization and wallet mutation flags are permanently false.
- Eleven xUnit methods including one two-case theory exercise exact conservation, equality, unresolved duplicate source, evidence missing, membership-fee classification, missing/zero, cohort coverage, altered lineage, invalid scope and long-maximum exact summation. Existing full-regression job executes the whole governance test project; no weakening of tests or policy.

## Deferred
TRN-DEC-021/022/023/039/047 remain open for operational financial rules, source rights, licensed custodian, actual backing, accounting, eligible cohort, rounding, historical entitlement and authorization. No persistence, endpoint, live data, ledger posting, wallet balance, payment, real allocation or release. No claim that this completes the finance engine. Exact-head CI and review pending; keep Draft/Open, no main merge, Stage, formal QA Gate, release or production.
