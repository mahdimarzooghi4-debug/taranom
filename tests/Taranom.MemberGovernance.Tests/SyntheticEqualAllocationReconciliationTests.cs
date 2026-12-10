using Taranom.MemberGovernance;
using Xunit;

namespace Taranom.MemberGovernance.Tests;

public sealed class SyntheticEqualAllocationReconciliationTests
{
    private const string Tenant = "test:tenant";
    private const string Operator = "test:operator";
    private const string Period = "test:period";
    private const string Policy = "test:policy-evidence";
    private const string CohortEvidence = "test:cohort-evidence";
    private const string Quantum = "test:abstract-quantum";
    private static SyntheticRevenueOriginClaim[] Origins() =>
        Enum.GetValues<SyntheticRevenueStream>().Select((stream, i) =>
            new SyntheticRevenueOriginClaim(Guid.NewGuid(), Tenant, Operator, Period,
                stream, stream == SyntheticRevenueStream.DirectTaranomIncome
                    ? SyntheticRevenueComponent.MembershipSubscription
                    : SyntheticRevenueComponent.Unspecified,
                $"test:source-{i}", 1, $"test:evidence-{i}",
                EvidenceCheck.Confirmed, EvidenceCheck.Confirmed, EvidenceCheck.Confirmed,
                EvidenceCheck.Confirmed)).ToArray();
    private static SyntheticAllocationContribution[] Contributions(SyntheticRevenueOriginClaim[] origins, long amount = 10) =>
        origins.Select(x => new SyntheticAllocationContribution(x.ClaimId, amount)).ToArray();
    private static string[] Cohort() => ["test:member-a", "test:member-b", "test:member-c"];
    private static SyntheticAllocationMemberRow[] Rows(long amount = 20) =>
        Cohort().Select(x => new SyntheticAllocationMemberRow(x, amount)).ToArray();
    private static SyntheticAllocationReconciliationRead Inspect(
        SyntheticRevenueOriginClaim[] origins, SyntheticAllocationContribution[] contributions,
        string[] cohort, SyntheticAllocationMemberRow[] rows,
        string policy = Policy, string cohortEvidence = CohortEvidence, string quantum = Quantum) =>
        SyntheticEqualAllocationReconciliation.Inspect(Tenant, Operator, Period,
            policy, cohortEvidence, quantum, origins, contributions, cohort, rows);
    private static void Denied(SyntheticAllocationReconciliationState expected, SyntheticAllocationReconciliationRead read)
    {
        Assert.Equal(expected, read.State);
        Assert.Null(read.ProposalFingerprint);
        Assert.False(read.FinancialRevenueRecognized);
        Assert.False(read.EligibilityDetermined);
        Assert.False(read.AllocationAuthorized);
        Assert.False(read.WalletCredited);
    }

    [Fact]
    public void CompleteEqualConservedProposalIsStillNotMoneyOrEligibility()
    {
        var origins = Origins();
        var result = Inspect(origins, Contributions(origins), Cohort(), Rows());
        Assert.Equal(SyntheticAllocationReconciliationState.StructurallyConsistentTestProposalOnly, result.State);
        Assert.Matches("^[A-F0-9]{64}$", result.ProposalFingerprint!);
        Assert.False(result.FinancialRevenueRecognized);
        Assert.False(result.EligibilityDetermined);
        Assert.False(result.AllocationAuthorized);
        Assert.False(result.WalletCredited);
    }

    [Fact]
    public void ReorderedPacketIsStableAndEveryChangedLineageOrAmountChangesFingerprint()
    {
        var origins = Origins();
        var amounts = Contributions(origins);
        var cohort = Cohort();
        var rows = Rows();
        var first = Inspect(origins, amounts, cohort, rows).ProposalFingerprint;
        Assert.NotNull(first);
        Assert.Equal(first, Inspect(origins.Reverse().ToArray(), amounts.Reverse().ToArray(),
            cohort.Reverse().ToArray(), rows.Reverse().ToArray()).ProposalFingerprint);
        Assert.NotEqual(first, Inspect(origins, amounts, cohort, rows, policy: "test:other-policy").ProposalFingerprint);
        Assert.NotEqual(first, Inspect(origins, amounts, cohort, rows, cohortEvidence: "test:other-cohort").ProposalFingerprint);
        Assert.NotEqual(first, Inspect(origins, amounts, cohort, rows, quantum: "test:other-quantum").ProposalFingerprint);
        var corrected = origins.ToArray();
        corrected[0] = corrected[0] with { UnderlyingEventRevision = 2 };
        Assert.NotEqual(first, Inspect(corrected, amounts, cohort, rows).ProposalFingerprint);
        Assert.NotEqual(first, Inspect(origins, Contributions(origins, 11), cohort, Rows(22)).ProposalFingerprint);
        var otherCohort = new[] { "test:member-a", "test:member-b", "test:member-d" };
        Assert.NotEqual(first, Inspect(origins, amounts, otherCohort,
            otherCohort.Select(x => new SyntheticAllocationMemberRow(x, 20)).ToArray()).ProposalFingerprint);
    }

    [Fact]
    public void DuplicateUnderlyingSourceAcrossStreamsOrRevisionsIsNotDoubleCounted()
    {
        var origins = Origins();
        origins[1] = origins[1] with {
            ClaimedUnderlyingRevenueEventRef = origins[0].ClaimedUnderlyingRevenueEventRef,
            UnderlyingEventRevision = 2 };
        Denied(SyntheticAllocationReconciliationState.RevenueEvidenceUnresolved,
            Inspect(origins, Contributions(origins), Cohort(), Rows()));
    }

    [Fact]
    public void EverySourceAndAllIndependentChecksAreRequired()
    {
        var origins = Origins();
        var incomplete = origins.Skip(1).ToArray();
        Denied(SyntheticAllocationReconciliationState.RevenueEvidenceUnresolved,
            Inspect(incomplete, Contributions(incomplete), Cohort(), Rows()));
        origins[0] = origins[0] with { ClaimedFinancialCustodianAuthority = EvidenceCheck.Missing };
        Denied(SyntheticAllocationReconciliationState.RevenueEvidenceUnresolved,
            Inspect(origins, Contributions(origins), Cohort(), Rows()));
        origins = Origins();
        origins[0] = origins[0] with { Component = SyntheticRevenueComponent.MembershipSubscription };
        Denied(SyntheticAllocationReconciliationState.InvalidInput,
            Inspect(origins, Contributions(origins), Cohort(), Rows()));
    }

    [Fact]
    public void UnknownAmountsAreNotZeroAndExplicitZeroIsOnlyTestEvidence()
    {
        var origins = Origins();
        var amounts = Contributions(origins, 0);
        var rows = Rows(0);
        Assert.Equal(SyntheticAllocationReconciliationState.StructurallyConsistentTestProposalOnly,
            Inspect(origins, amounts, Cohort(), rows).State);
        amounts[0] = amounts[0] with { ProposedQuanta = null };
        Denied(SyntheticAllocationReconciliationState.MissingContribution,
            Inspect(origins, amounts, Cohort(), rows));
        Denied(SyntheticAllocationReconciliationState.MissingContribution,
            Inspect(origins, Contributions(origins, 0).Skip(1).ToArray(), Cohort(), rows));
        rows[0] = rows[0] with { ProposedQuanta = null };
        Denied(SyntheticAllocationReconciliationState.MissingMemberAmount,
            Inspect(origins, Contributions(origins, 0), Cohort(), rows));
    }

    [Fact]
    public void DuplicateOrForeignContributionsAndMembersAreRejected()
    {
        var origins = Origins();
        var amounts = Contributions(origins);
        amounts[0] = amounts[1];
        Denied(SyntheticAllocationReconciliationState.InvalidInput, Inspect(origins, amounts, Cohort(), Rows()));
        amounts[0] = new(Guid.NewGuid(), 10);
        Denied(SyntheticAllocationReconciliationState.InvalidInput, Inspect(origins, amounts, Cohort(), Rows()));
        var rows = Rows();
        rows[0] = rows[1];
        Denied(SyntheticAllocationReconciliationState.InvalidInput, Inspect(origins, Contributions(origins), Cohort(), rows));
        Denied(SyntheticAllocationReconciliationState.InvalidInput,
            Inspect(origins, Contributions(origins), ["test:member-a", "test:member-a"], Rows()));
        Denied(SyntheticAllocationReconciliationState.CohortMismatch,
            Inspect(origins, Contributions(origins), Cohort(), Rows().Skip(1).ToArray()));
        rows = Rows();
        rows[0] = rows[0] with { MemberRef = "test:outside-cohort" };
        Denied(SyntheticAllocationReconciliationState.CohortMismatch, Inspect(origins, Contributions(origins), Cohort(), rows));
        Denied(SyntheticAllocationReconciliationState.MissingCohort, Inspect(origins, Contributions(origins), [], []));
    }

    [Theory]
    [InlineData(19)]
    [InlineData(21)]
    public void UnderAndOverDistributionNeverAssignResidual(long amount)
    {
        var origins = Origins();
        Denied(amount < 20 ? SyntheticAllocationReconciliationState.UnassignedRemainder
            : SyntheticAllocationReconciliationState.OverAllocated,
            Inspect(origins, Contributions(origins), Cohort(), Rows(amount)));
    }

    [Fact]
    public void ConservedButUnequalRowsAreRejectedAndIndivisiblePoolRemainsUnassigned()
    {
        var origins = Origins();
        var rows = Rows();
        rows[0] = rows[0] with { ProposedQuanta = 19 };
        rows[1] = rows[1] with { ProposedQuanta = 21 };
        Denied(SyntheticAllocationReconciliationState.UnequalMemberAmounts,
            Inspect(origins, Contributions(origins), Cohort(), rows));
        var contributions = Contributions(origins);
        contributions[0] = contributions[0] with { ProposedQuanta = 11 };
        Denied(SyntheticAllocationReconciliationState.UnassignedRemainder,
            Inspect(origins, contributions, Cohort(), Rows()));
    }

    [Fact]
    public void ExactSummationDoesNotOverflowAtLongMaximum()
    {
        var origins = Origins();
        var cohort = Enumerable.Range(0, 6).Select(i => $"test:member-{i}").ToArray();
        var rows = cohort.Select(x => new SyntheticAllocationMemberRow(x, long.MaxValue)).ToArray();
        var values = Contributions(origins, long.MaxValue);
        Assert.Equal(SyntheticAllocationReconciliationState.StructurallyConsistentTestProposalOnly,
            Inspect(origins, values, cohort, rows).State);
        values[0] = values[0] with { ProposedQuanta = long.MaxValue - 1 };
        Denied(SyntheticAllocationReconciliationState.OverAllocated, Inspect(origins, values, cohort, rows));
    }

    [Fact]
    public void RealMarkersNegativeAmountsAndCrossScopeAreInvalid()
    {
        var origins = Origins();
        var amounts = Contributions(origins);
        Denied(SyntheticAllocationReconciliationState.InvalidInput, Inspect(origins, amounts, Cohort(), Rows(), policy: "live-policy"));
        Denied(SyntheticAllocationReconciliationState.InvalidInput, Inspect(origins, amounts, Cohort(), Rows(), quantum: "IRR"));
        var rows = Rows();
        rows[0] = rows[0] with { MemberRef = "member-real" };
        Denied(SyntheticAllocationReconciliationState.InvalidInput, Inspect(origins, amounts, Cohort(), rows));
        amounts[0] = amounts[0] with { ProposedQuanta = -1 };
        Denied(SyntheticAllocationReconciliationState.InvalidInput, Inspect(origins, amounts, Cohort(), Rows()));
        rows = Rows();
        rows[0] = rows[0] with { ProposedQuanta = -1 };
        Denied(SyntheticAllocationReconciliationState.InvalidInput, Inspect(origins, Contributions(origins), Cohort(), rows));
        origins[0] = origins[0] with { ClaimedFinancialPeriodRef = "test:another-period" };
        Denied(SyntheticAllocationReconciliationState.InvalidInput, Inspect(origins, Contributions(origins), Cohort(), Rows()));
    }
}
