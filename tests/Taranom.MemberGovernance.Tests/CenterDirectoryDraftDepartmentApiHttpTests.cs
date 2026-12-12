using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Npgsql;
using Xunit;

namespace Taranom.MemberGovernance.Tests;

[Collection("AppointmentApiHttp")]
public sealed class CenterDirectoryDraftDepartmentApiHttpTests
{
    private static string Root(string center) => $"/api/v1/centers/{center}";

    [Fact]
    public async Task CenterRosterCanDefineDepartmentsAndTrackDoctorAffiliationsWithoutGrantingAuthority()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var setup = new AppointmentApiFixture(ct);
        var center = "center-department-" + Guid.NewGuid().ToString("N");
        var other = "center-department-other-" + Guid.NewGuid().ToString("N");
        var subject = "department-roster-" + Guid.NewGuid().ToString("N");
        var foreign = "department-foreign-" + Guid.NewGuid().ToString("N");
        await setup.GrantAsync(subject, "CenterRosterManage", center, ct);
        await setup.GrantAsync(foreign, "CenterRosterManage", other, ct);
        using var owner = setup.AuthenticatedIdentityClient(subject);
        using var outsider = setup.AuthenticatedIdentityClient(foreign);
        using var anonymous = setup.Factory.CreateClient();

        var list = Root(center) + "/department-drafts";
        var department = list + "/department-a";
        var doctor = Root(center) + "/doctor-drafts/doctor-a";
        var relation = doctor + "/department-drafts/department-a";
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync(list, ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await outsider.GetAsync(list, ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync(list, ct)).StatusCode);
        // A grant without a canonical center must remain denied (fixture does not seed this prefix).
        var orphan = "unregistered-department-" + Guid.NewGuid().ToString("N");
        await setup.GrantAsync(subject, "CenterRosterManage", orphan, ct);
        Assert.Equal(HttpStatusCode.Forbidden, (await owner.GetAsync(Root(orphan) + "/department-drafts", ct)).StatusCode);

        var id = Guid.NewGuid();
        var first = new { requestId = id, expectedRevision = 0L, displayName = "بخش اعلامی" };
        using var applied = await owner.PutAsJsonAsync(department, first, ct);
        Assert.Equal(HttpStatusCode.OK, applied.StatusCode);
        using var appliedJson = await applied.Content.ReadFromJsonAsync<JsonDocument>(ct);
        Assert.Equal("UNVERIFIED_DRAFT", appliedJson!.RootElement.GetProperty("verificationState").GetString());
        Assert.Equal(1, appliedJson.RootElement.GetProperty("revision").GetInt64());
        using var replay = await owner.PutAsJsonAsync(department, first, ct);
        using var replayJson = await replay.Content.ReadFromJsonAsync<JsonDocument>(ct);
        Assert.Equal("Replayed", replayJson!.RootElement.GetProperty("outcome").GetString());

        Assert.Equal(HttpStatusCode.Conflict, (await owner.PutAsJsonAsync(department,
            new { requestId = id, expectedRevision = 0L, displayName = "نام دیگر" }, ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PutAsJsonAsync(department,
            new { requestId = Guid.NewGuid(), expectedRevision = 0L, displayName = "نام دیگر" }, ct)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PutAsJsonAsync(department,
            new { requestId = Guid.NewGuid(), displayName = "Missing revision" }, ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await outsider.PutAsJsonAsync(department, first, ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await owner.PutAsJsonAsync(relation,
            new { requestId = Guid.NewGuid(), expectedRevision = 0L, assigned = true }, ct)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await owner.PutAsJsonAsync(doctor,
            new { requestId = Guid.NewGuid(), expectedRevision = 0L, displayName = "پزشک اعلامی", specialty = "تخصص اعلامی" }, ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await owner.PutAsJsonAsync(doctor + "/department-drafts/missing",
            new { requestId = Guid.NewGuid(), expectedRevision = 0L, assigned = true }, ct)).StatusCode);
        var assignedId = Guid.NewGuid();
        var assignment = new { requestId = assignedId, expectedRevision = 0L, assigned = true };
        Assert.Equal(HttpStatusCode.OK, (await owner.PutAsJsonAsync(relation, assignment, ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PutAsJsonAsync(relation,
            new { requestId = Guid.NewGuid(), expectedRevision = 1L, assigned = true }, ct)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PutAsJsonAsync(relation,
            new { requestId = Guid.NewGuid(), expectedRevision = 1L }, ct)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PutAsJsonAsync(relation,
            new { requestId = Guid.NewGuid(), expectedRevision = 1L, assigned = false, verified = true }, ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await owner.PutAsJsonAsync(relation,
            new { requestId = Guid.NewGuid(), expectedRevision = 1L, assigned = false }, ct)).StatusCode);
        using var oldReplay = await owner.PutAsJsonAsync(relation, assignment, ct);
        using var oldReplayJson = await oldReplay.Content.ReadFromJsonAsync<JsonDocument>(ct);
        Assert.Equal("Replayed", oldReplayJson!.RootElement.GetProperty("outcome").GetString());

        using var response = await owner.GetAsync(doctor + "/department-drafts", ct);
        Assert.Equal("no-store", response.Headers.CacheControl?.ToString());
        using var result = await response.Content.ReadFromJsonAsync<JsonDocument>(ct);
        var row = Assert.Single(result!.RootElement.GetProperty("departments").EnumerateArray());
        Assert.Equal(2L, row.GetProperty("revision").GetInt64());
        Assert.False(row.GetProperty("assigned").GetBoolean());
        Assert.Equal("UNVERIFIED_DRAFT", row.GetProperty("verificationState").GetString());
        Assert.Equal(HttpStatusCode.Forbidden, (await outsider.GetAsync(doctor + "/department-drafts", ct)).StatusCode);

        await using var db = NpgsqlDataSource.Create(Environment.GetEnvironmentVariable("TARANOM_TEST_PG")!);
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var count = new NpgsqlCommand("""
            SELECT count(*) FROM taranom_center_department_draft_event
            WHERE center_ref=@center AND department_ref='department-a'
            """, conn);
        count.Parameters.AddWithValue("center", center);
        Assert.Equal(3L, (long)(await count.ExecuteScalarAsync(ct))!);
        await using var edit = new NpgsqlCommand("""
            UPDATE taranom_center_department_draft_event SET assigned=true
            WHERE center_ref=@center AND doctor_ref='doctor-a'
            """, conn);
        edit.Parameters.AddWithValue("center", center);
        Assert.Equal("55000", (await Assert.ThrowsAsync<PostgresException>(
            async () => await edit.ExecuteNonQueryAsync(ct))).SqlState);
        await using var delete = new NpgsqlCommand("""
            DELETE FROM taranom_center_department_draft_event WHERE center_ref=@center
            """, conn);
        delete.Parameters.AddWithValue("center", center);
        Assert.Equal("55000", (await Assert.ThrowsAsync<PostgresException>(
            async () => await delete.ExecuteNonQueryAsync(ct))).SqlState);
        await using var truncate = new NpgsqlCommand("TRUNCATE taranom_center_department_draft_event", conn);
        Assert.Equal("55000", (await Assert.ThrowsAsync<PostgresException>(
            async () => await truncate.ExecuteNonQueryAsync(ct))).SqlState);

        await using var revoke = new NpgsqlCommand("""
            UPDATE taranom_panel_access_grant SET grant_state='revoked',grant_not_revoked=false
            WHERE subject=@subject AND capability='CenterRosterManage' AND scope_ref=@center
            """, conn);
        revoke.Parameters.AddWithValue("center", center);
        revoke.Parameters.AddWithValue("subject", subject);
        Assert.Equal(1, await revoke.ExecuteNonQueryAsync(ct));
        Assert.Equal(HttpStatusCode.Forbidden, (await owner.GetAsync(list, ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await owner.PutAsJsonAsync(relation,
            new { requestId = Guid.NewGuid(), expectedRevision = 2L, assigned = true }, ct)).StatusCode);
    }

    [Fact]
    public async Task DepartmentVersionsAreConcurrentSafeAndBoundedByCenter()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var setup = new AppointmentApiFixture(ct);
        var center = "center-department-page-" + Guid.NewGuid().ToString("N");
        var subject = "department-writer-" + Guid.NewGuid().ToString("N");
        await setup.GrantAsync(subject, "CenterRosterManage", center, ct);
        using var owner = setup.AuthenticatedIdentityClient(subject);
        var list = Root(center) + "/department-drafts";
        var outcomes = await Task.WhenAll(new[] { "First", "Second" }.Select(name =>
            owner.PutAsJsonAsync(list + "/dept-00",
                new { requestId = Guid.NewGuid(), expectedRevision = 0L, displayName = name }, ct)));
        Assert.Single(outcomes, x => x.StatusCode == HttpStatusCode.OK);
        Assert.Single(outcomes, x => x.StatusCode == HttpStatusCode.Conflict);
        foreach (var response in outcomes) response.Dispose();
        for (var i = 1; i < 26; i++)
            Assert.Equal(HttpStatusCode.OK, (await owner.PutAsJsonAsync(list + $"/dept-{i:D2}",
                new { requestId = Guid.NewGuid(), expectedRevision = 0L, displayName = "Declared department" }, ct)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await owner.PutAsJsonAsync(list + "/dept-00",
            new { requestId = Guid.NewGuid(), expectedRevision = 1L, displayName = "Updated declaration" }, ct)).StatusCode);
        using var first = await owner.GetFromJsonAsync<JsonDocument>(list, ct);
        var page = first!.RootElement.GetProperty("departments").EnumerateArray().ToArray();
        Assert.Equal(25, page.Length);
        Assert.Equal("Updated declaration", page[0].GetProperty("displayName").GetString());
        Assert.Equal(2L, page[0].GetProperty("revision").GetInt64());
        var cursor = first.RootElement.GetProperty("nextAfter").GetString();
        Assert.Equal("dept-24", cursor);
        using var last = await owner.GetFromJsonAsync<JsonDocument>(list + "?after=" + cursor, ct);
        Assert.Equal("dept-25", Assert.Single(last!.RootElement.GetProperty("departments").EnumerateArray())
            .GetProperty("departmentRef").GetString());
        Assert.Equal(JsonValueKind.Null, last.RootElement.GetProperty("nextAfter").ValueKind);
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.GetAsync(list + "?after=a&after=b", ct)).StatusCode);
    }
}
