using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Xunit;

namespace Taranom.MemberGovernance.Tests;

[Collection("AppointmentApiHttp")]
public sealed class MemberProfileMembershipPreparationApiHttpTests
{
    private const string Route = "/api/v1/me/membership-preparation";
    private const string Profile = "/api/v1/me/profile";

    private static async Task SaveProfile(HttpClient owner, long revision, CancellationToken ct)
    {
        using var response = await owner.PutAsJsonAsync(Profile, new
        {
            requestId = Guid.NewGuid(), expectedRevision = revision,
            fullName = "Membership preparation test", birthDate = (string?)null, city = ""
        }, ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task OwnerDraftPinsProfileAndReplaysEvenAfterProfileChanges()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var setup = new AppointmentApiFixture(ct);
        using var anonymous = setup.Factory.CreateClient();
        using var owner = setup.AuthenticatedIdentityClient("preparation-owner-" + Guid.NewGuid().ToString("N"));
        using var other = setup.AuthenticatedIdentityClient("preparation-other-" + Guid.NewGuid().ToString("N"));
        var id = Guid.NewGuid();
        var command = new { requestId = id, expectedProfileRevision = 1 };
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync(Route, ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.PostAsJsonAsync(Route, command, ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsJsonAsync(Route, command, ct)).StatusCode);
        await SaveProfile(owner, 0, ct);
        using var applied = await owner.PostAsJsonAsync(Route, command, ct);
        Assert.Equal(HttpStatusCode.OK, applied.StatusCode);
        using var receipt = await applied.Content.ReadFromJsonAsync<JsonDocument>(ct);
        Assert.Equal("Applied", receipt!.RootElement.GetProperty("outcome").GetString());
        var created = receipt.RootElement.GetProperty("draft");
        Assert.Equal(id, created.GetProperty("requestId").GetGuid());
        Assert.Equal(1, created.GetProperty("profileRevision").GetInt64());
        Assert.Equal(3, created.EnumerateObject().Count());

        using var read = await owner.GetAsync(Route, ct);
        Assert.Equal("no-store", read.Headers.CacheControl?.ToString());
        using var state = await read.Content.ReadFromJsonAsync<JsonDocument>(ct);
        Assert.Equal(1, state!.RootElement.GetProperty("currentProfileRevision").GetInt64());
        Assert.Equal(id, state.RootElement.GetProperty("draft").GetProperty("requestId").GetGuid());

        using var isolated = await other.GetFromJsonAsync<JsonDocument>(Route + "?requestId=" + id, ct);
        Assert.Equal(0, isolated!.RootElement.GetProperty("currentProfileRevision").GetInt64());
        Assert.Equal(JsonValueKind.Null, isolated.RootElement.GetProperty("draft").ValueKind);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.GetAsync(Route + "?subject=other", ct)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.GetAsync(Route + "?requestId=" + id + "&requestId=" + id, ct)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync(Route,
            new { requestId = Guid.NewGuid(), expectedProfileRevision = 1, activated = true }, ct)).StatusCode);

        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsJsonAsync(Route,
            new { requestId = Guid.NewGuid(), expectedProfileRevision = 1 }, ct)).StatusCode);
        await SaveProfile(owner, 1, ct);
        using var replay = await owner.PostAsJsonAsync(Route, command, ct);
        Assert.Equal(HttpStatusCode.OK, replay.StatusCode);
        using var replayJson = await replay.Content.ReadFromJsonAsync<JsonDocument>(ct);
        Assert.Equal("Replayed", replayJson!.RootElement.GetProperty("outcome").GetString());
        Assert.Equal(created.GetRawText(), replayJson.RootElement.GetProperty("draft").GetRawText());
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsJsonAsync(Route,
            new { requestId = id, expectedProfileRevision = 2 }, ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsJsonAsync(Route,
            new { requestId = Guid.NewGuid(), expectedProfileRevision = 1 }, ct)).StatusCode);
        var next = Guid.NewGuid();
        Assert.Equal(HttpStatusCode.OK, (await owner.PostAsJsonAsync(Route,
            new { requestId = next, expectedProfileRevision = 2 }, ct)).StatusCode);
        using var latest = await owner.GetFromJsonAsync<JsonDocument>(Route, ct);
        Assert.Equal(2, latest!.RootElement.GetProperty("currentProfileRevision").GetInt64());
        Assert.Equal(next, latest.RootElement.GetProperty("draft").GetProperty("requestId").GetGuid());
        using var exact = await owner.GetFromJsonAsync<JsonDocument>(Route + "?requestId=" + id, ct);
        Assert.Equal(2, exact!.RootElement.GetProperty("currentProfileRevision").GetInt64());
        Assert.Equal(1, exact.RootElement.GetProperty("draft").GetProperty("profileRevision").GetInt64());
        using var scopes = await owner.GetFromJsonAsync<JsonDocument>("/api/v1/me/appointment-scopes", ct);
        Assert.Empty(scopes!.RootElement.GetProperty("appointmentScopes").EnumerateArray());
    }

    [Fact]
    public async Task ConcurrentDistinctRequestsProduceOneDraftAndSameRequestReplays()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var setup = new AppointmentApiFixture(ct);
        using var owner = setup.AuthenticatedIdentityClient("preparation-race-" + Guid.NewGuid().ToString("N"));
        await SaveProfile(owner, 0, ct);
        var first = Guid.NewGuid();
        var second = Guid.NewGuid();
        var responses = await Task.WhenAll(new[] { first, second }.Select(id =>
            owner.PostAsJsonAsync(Route, new { requestId = id, expectedProfileRevision = 1 }, ct)));
        Assert.Single(responses, response => response.StatusCode == HttpStatusCode.OK);
        Assert.Single(responses, response => response.StatusCode == HttpStatusCode.Conflict);
        foreach (var response in responses) response.Dispose();
        using var current = await owner.GetFromJsonAsync<JsonDocument>(Route, ct);
        var winner = current!.RootElement.GetProperty("draft").GetProperty("requestId").GetGuid();
        var repeats = await Task.WhenAll(Enumerable.Range(0, 2).Select(_ => owner.PostAsJsonAsync(Route,
            new { requestId = winner, expectedProfileRevision = 1 }, ct)));
        Assert.All(repeats, response => Assert.Equal(HttpStatusCode.OK, response.StatusCode));
        foreach (var response in repeats)
        {
            using (response)
            using (var json = await response.Content.ReadFromJsonAsync<JsonDocument>(ct))
                Assert.Equal("Replayed", json!.RootElement.GetProperty("outcome").GetString());
        }
    }
}
