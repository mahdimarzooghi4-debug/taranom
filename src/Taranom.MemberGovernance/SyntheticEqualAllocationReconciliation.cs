using System.Numerics;
using System.Security.Cryptography;
using System.Text.Json;

namespace Taranom.MemberGovernance;

// Structural comparison of supplied test-only evidence, NOT an allocation engine.
// Quanta are arbitrary integer fixture units, never a choice of currency or rounding policy.
internal readonly record struct SyntheticAllocationContribution(Guid ClaimId, long? ProposedQuanta);
internal readonly record struct SyntheticAllocationMemberRow(string? MemberRef, long? ProposedQuanta);
internal enum SyntheticAllocationReconciliationState
{
    InvalidInput = 1,
    RevenueEvidenceUnresolved = 2,
    MissingContribution = 3,
    MissingCohort = 4,
    CohortMismatch = 5,
    MissingMemberAmount = 6,
    UnequalMemberAmounts = 7,
    UnassignedRemainder = 8,
    OverAllocated = 9,
    StructurallyConsistentTestProposalOnly = 10
}
internal readonly record struct SyntheticAllocationReconciliationRead(
    SyntheticAllocationReconciliationState State,
    string? ProposalFingerprint)
{
    internal bool FinancialRevenueRecognized => false;
    internal bool EligibilityDetermined => false;
    internal bool AllocationAuthorized => false;
    internal bool WalletCredited => false;
}

// TRN-BIZ-005/026/027: exact equal share is tested only against an
// explicitly supplied hypothetical cohort and proposed contributions.
// Does not derive a share, choose a rate, distribute residuals, or recognize money.
internal static class SyntheticEqualAllocationReconciliation
{
    internal static SyntheticAllocationReconciliationRead Inspect(
        string? tenantRef, string? operatorRef, string? periodRef,
        string? policyEvidenceRef, string? cohortEvidenceRef, string? quantumRef,
        IReadOnlyList<SyntheticRevenueOriginClaim>? originClaims,
        IReadOnlyList<SyntheticAllocationContribution>? contributions,
        IReadOnlyList<string>? proposedCohort,
        IReadOnlyList<SyntheticAllocationMemberRow>? proposedRows)
    {
        static SyntheticAllocationReconciliationRead Result(SyntheticAllocationReconciliationState state)
            => new(state, null);

        if (!Test(tenantRef) || !Test(operatorRef) || !Test(periodRef) ||
            !Test(policyEvidenceRef) || !Test(cohortEvidenceRef) || !Test(quantumRef) ||
            originClaims is null || contributions is null || proposedCohort is null || proposedRows is null)
            return Result(SyntheticAllocationReconciliationState.InvalidInput);

        // Materialize once so all checks and the digest refer to the same values.
        var origins = originClaims.ToArray();
        var values = contributions.ToArray();
        var cohort = proposedCohort.ToArray();
        var rows = proposedRows.ToArray();
        var sourceMap = SyntheticSixRevenueEvidenceMap.Inspect(tenantRef, operatorRef, periodRef, origins);
        if (sourceMap.State == SyntheticRevenueMapStatus.InvalidInput)
            return Result(SyntheticAllocationReconciliationState.InvalidInput);
        if (sourceMap.State != SyntheticRevenueMapStatus.UnverifiedSixSourceClaimsOnly)
            return Result(SyntheticAllocationReconciliationState.RevenueEvidenceUnresolved);

        var originIds = origins.Select(x => x.ClaimId).ToHashSet();
        var valueIds = new HashSet<Guid>();
        foreach (var value in values)
            if (!originIds.Contains(value.ClaimId) || !valueIds.Add(value.ClaimId) ||
                value.ProposedQuanta is < 0)
                return Result(SyntheticAllocationReconciliationState.InvalidInput);
        if (!originIds.SetEquals(valueIds) || values.Any(x => x.ProposedQuanta is null))
            return Result(SyntheticAllocationReconciliationState.MissingContribution);

        var members = new HashSet<string>(StringComparer.Ordinal);
        foreach (var member in cohort)
            if (!Test(member) || !members.Add(member))
                return Result(SyntheticAllocationReconciliationState.InvalidInput);
        var rowMembers = new HashSet<string>(StringComparer.Ordinal);
        foreach (var row in rows)
            if (!Test(row.MemberRef) || !rowMembers.Add(row.MemberRef!) || row.ProposedQuanta is < 0)
                return Result(SyntheticAllocationReconciliationState.InvalidInput);
        if (members.Count == 0)
            return Result(SyntheticAllocationReconciliationState.MissingCohort);
        if (!members.SetEquals(rowMembers))
            return Result(SyntheticAllocationReconciliationState.CohortMismatch);
        if (rows.Any(x => x.ProposedQuanta is null))
            return Result(SyntheticAllocationReconciliationState.MissingMemberAmount);
        if (rows.Any(x => x.ProposedQuanta != rows[0].ProposedQuanta))
            return Result(SyntheticAllocationReconciliationState.UnequalMemberAmounts);

        // Exact unbounded integer addition avoids overflow or silent decimal
        // rounding. No division and no automatic remainder distribution.
        var proposedPool = values.Aggregate(BigInteger.Zero, (sum, x) => sum + x.ProposedQuanta!.Value);
        var proposedDistributed = rows.Aggregate(BigInteger.Zero, (sum, x) => sum + x.ProposedQuanta!.Value);
        if (proposedDistributed < proposedPool)
            return Result(SyntheticAllocationReconciliationState.UnassignedRemainder);
        if (proposedDistributed > proposedPool)
            return Result(SyntheticAllocationReconciliationState.OverAllocated);

        // Deterministic checksum of the exact proposal, not source authentication.
        // Explicit projection pins the serialization contract and includes all
        // underlying origin fields and claimed evidence checks.
        var packet = new
        {
            Version = "taranom.synthetic-equal-allocation-reconciliation.v1",
            Tenant = tenantRef, Operator = operatorRef, Period = periodRef,
            Policy = policyEvidenceRef, CohortEvidence = cohortEvidenceRef, Quantum = quantumRef,
            Origins = origins.OrderBy(x => x.ClaimId).Select(x => new
            {
                x.ClaimId, x.TenantRef, x.OperatingScopeRef, x.ClaimedFinancialPeriodRef,
                x.Stream, x.Component, x.ClaimedUnderlyingRevenueEventRef, x.UnderlyingEventRevision,
                x.UnverifiedEvidenceRef, x.ClaimedLawfulSource, x.ClaimedAccountingClassification,
                x.ClaimedFinancialCustodianAuthority, x.ClaimedIndependentAntiDoubleCountReview
            }).ToArray(),
            Contributions = values.OrderBy(x => x.ClaimId).ToArray(),
            Cohort = cohort.OrderBy(x => x, StringComparer.Ordinal).ToArray(),
            Rows = rows.OrderBy(x => x.MemberRef, StringComparer.Ordinal).ToArray()
        };
        return new(SyntheticAllocationReconciliationState.StructurallyConsistentTestProposalOnly,
            Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(packet))));
    }

    private static bool Test(string? value) =>
        value is { Length: > 5 and <= 128 } && value.StartsWith("test:", StringComparison.Ordinal) &&
        value.Skip(5).All(ch => char.IsAsciiLetterOrDigit(ch) || ch is '-' or '_' or ':');
}
