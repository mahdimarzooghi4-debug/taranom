using System.Numerics;
using System.Security.Cryptography;
using System.Text.Json;

namespace Taranom.MemberGovernance;

// Scenario projection only. This accepts explicitly supplied hypothetical
// rates; it never chooses rates, recognizes income, resolves eligibility,
// posts a wallet credit, or authorizes payment.
internal enum SyntheticRevenueScenarioStatus
{
    InvalidInput = 1,
    RevenueEvidenceUnresolved = 2,
    MissingSourceScenario = 3,
    MissingCohort = 4,
    SyntheticScenarioProjectionOnly = 5
}

internal readonly record struct SyntheticRevenueScenarioInput(
    Guid ClaimId,
    long? GrossQuanta,
    int? HypotheticalMemberShareBasisPoints);

internal readonly record struct SyntheticSixRevenueScenarioRead(
    SyntheticRevenueScenarioStatus State,
    string? ScenarioFingerprint,
    BigInteger PoolNumerator,
    BigInteger PoolDenominator,
    BigInteger EqualMemberShareNumerator,
    BigInteger EqualMemberShareDenominator)
{
    internal bool FinancialRevenueRecognized => false;
    internal bool EligibilityDetermined => false;
    internal bool AllocationAuthorized => false;
    internal bool WalletCredited => false;
    internal bool PaymentAuthorized => false;
}

// TRN-BIZ-004/005/026/027: exact, arbitrary-precision scenario math across
// the six named revenue streams. Gross values use caller-supplied abstract
// test quanta. Each source's hypothetical fixed share is caller-supplied in
// basis points (0..10000); no source-specific rate is embedded here.
// Equal sharing is computed as an exact rational fraction, with no rounding
// or remainder assignment. A supplied cohort is hypothetical, not eligibility.
internal static class SyntheticSixRevenueScenarioProjector
{
    private const int BasisPointDenominator = 10_000;

    internal static SyntheticSixRevenueScenarioRead Project(
        string? tenantRef,
        string? operatorRef,
        string? periodRef,
        string? policyEvidenceRef,
        string? cohortEvidenceRef,
        string? quantumRef,
        IReadOnlyList<SyntheticRevenueOriginClaim>? originClaims,
        IReadOnlyList<SyntheticRevenueScenarioInput>? sourceInputs,
        IReadOnlyList<string>? hypotheticalCohort)
    {
        static SyntheticSixRevenueScenarioRead Result(SyntheticRevenueScenarioStatus state) =>
            new(state, null, BigInteger.Zero, BigInteger.Zero, BigInteger.Zero, BigInteger.Zero);

        if (!Test(tenantRef) || !Test(operatorRef) || !Test(periodRef) ||
            !Test(policyEvidenceRef) || !Test(cohortEvidenceRef) || !Test(quantumRef) ||
            originClaims is null || sourceInputs is null || hypotheticalCohort is null)
            return Result(SyntheticRevenueScenarioStatus.InvalidInput);

        // Materialize once so validation, arithmetic, and fingerprint bind the
        // same exact inputs.
        var origins = originClaims.ToArray();
        var inputs = sourceInputs.ToArray();
        var cohort = hypotheticalCohort.ToArray();

        var sourceMap = SyntheticSixRevenueEvidenceMap.Inspect(
            tenantRef, operatorRef, periodRef, origins);
        if (sourceMap.State == SyntheticRevenueMapStatus.InvalidInput)
            return Result(SyntheticRevenueScenarioStatus.InvalidInput);
        if (sourceMap.State != SyntheticRevenueMapStatus.UnverifiedSixSourceClaimsOnly)
            return Result(SyntheticRevenueScenarioStatus.RevenueEvidenceUnresolved);

        var originIds = origins.Select(x => x.ClaimId).ToHashSet();
        var inputIds = new HashSet<Guid>();
        foreach (var input in inputs)
        {
            if (input.ClaimId == Guid.Empty || !originIds.Contains(input.ClaimId) ||
                !inputIds.Add(input.ClaimId) || input.GrossQuanta is < 0 ||
                input.HypotheticalMemberShareBasisPoints is < 0 or > BasisPointDenominator)
                return Result(SyntheticRevenueScenarioStatus.InvalidInput);
        }

        if (!originIds.SetEquals(inputIds) ||
            inputs.Any(x => x.GrossQuanta is null ||
                            x.HypotheticalMemberShareBasisPoints is null))
            return Result(SyntheticRevenueScenarioStatus.MissingSourceScenario);

        var members = new HashSet<string>(StringComparer.Ordinal);
        foreach (var member in cohort)
            if (!Test(member) || !members.Add(member))
                return Result(SyntheticRevenueScenarioStatus.InvalidInput);
        if (members.Count == 0)
            return Result(SyntheticRevenueScenarioStatus.MissingCohort);

        // Keep the entire calculation rational. The pool is
        // sum(gross quanta * source basis points) / 10000. An equal member
        // share divides that numerator by the hypothetical cohort count too.
        // No currency, rounding, reserve treatment, or remainder policy is
        // selected by this scenario helper.
        var poolNumerator = inputs.Aggregate(
            BigInteger.Zero,
            (sum, x) => sum + (BigInteger)x.GrossQuanta!.Value *
                x.HypotheticalMemberShareBasisPoints!.Value);
        var poolDenominator = new BigInteger(BasisPointDenominator);
        var memberDenominator = poolDenominator * members.Count;

        var packet = new
        {
            Version = "taranom.synthetic-six-revenue-scenario.v1",
            Tenant = tenantRef,
            Operator = operatorRef,
            Period = periodRef,
            PolicyEvidence = policyEvidenceRef,
            CohortEvidence = cohortEvidenceRef,
            Quantum = quantumRef,
            Origins = origins.OrderBy(x => x.ClaimId).ToArray(),
            Inputs = inputs.OrderBy(x => x.ClaimId).ToArray(),
            HypotheticalCohort = cohort.OrderBy(x => x, StringComparer.Ordinal).ToArray()
        };
        var fingerprint = Convert.ToHexString(
            SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(packet)));

        return new(
            SyntheticRevenueScenarioStatus.SyntheticScenarioProjectionOnly,
            fingerprint,
            poolNumerator,
            poolDenominator,
            poolNumerator,
            memberDenominator);
    }

    private static bool Test(string? value) =>
        value is { Length: > 5 and <= 128 } &&
        value.StartsWith("test:", StringComparison.Ordinal) &&
        value.Skip(5).All(ch =>
            char.IsAsciiLetterOrDigit(ch) || ch is '-' or '_' or ':');
}
