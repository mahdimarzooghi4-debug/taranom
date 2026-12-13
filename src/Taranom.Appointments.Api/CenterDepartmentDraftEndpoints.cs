using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Npgsql;
using NpgsqlTypes;
using Taranom.MemberGovernance;
using Taranom.PanelAccess.AspNetCore;

namespace Taranom.Appointments.Api;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record CenterDepartmentDraftMutation(Guid RequestId, [property: JsonRequired] long ExpectedRevision, string DisplayName);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record CenterDoctorDepartmentDraftMutation(Guid RequestId, [property: JsonRequired] long ExpectedRevision, [property: JsonRequired] bool Assigned);

// Private center roster declarations. Never publish, qualify or grant a doctor clinical access.
internal static class CenterDepartmentDraftEndpoints
{
    internal static void MapCenterDepartmentDraftEndpoints(this WebApplication app)
    {
        var center = app.MapGroup("/api/v1/centers/{centerRef}");
        center.MapGet("/department-drafts", (string centerRef, HttpContext context,
            NpgsqlDataSource db, CancellationToken ct) => ListAsync(centerRef, "", context, db, ct))
            .RequirePanelCapability(PanelCapability.CenterRosterManage);
        center.MapGet("/doctor-drafts/{doctorRef}/department-drafts", (string centerRef, string doctorRef,
            HttpContext context, NpgsqlDataSource db, CancellationToken ct) =>
                ListAsync(centerRef, doctorRef, context, db, ct))
            .RequirePanelCapability(PanelCapability.CenterRosterManage);
        center.MapPut("/department-drafts/{departmentRef}", async (string centerRef, string departmentRef,
            CenterDepartmentDraftMutation input, HttpContext context, NpgsqlDataSource db, CancellationToken ct) =>
        {
            var name = input.DisplayName?.Trim();
            if (!ValidText(name, 140))
                return Results.BadRequest(new { code = "INVALID_DEPARTMENT_DRAFT" });
            return await WriteAsync(centerRef, departmentRef, "", input.RequestId, input.ExpectedRevision,
                name, null, context, db, ct);
        }).RequirePanelCapability(PanelCapability.CenterRosterManage);
        center.MapPut("/doctor-drafts/{doctorRef}/department-drafts/{departmentRef}", (string centerRef,
            string doctorRef, string departmentRef, CenterDoctorDepartmentDraftMutation input,
            HttpContext context, NpgsqlDataSource db, CancellationToken ct) =>
                WriteAsync(centerRef, departmentRef, doctorRef, input.RequestId, input.ExpectedRevision,
                    null, input.Assigned, context, db, ct))
            .RequirePanelCapability(PanelCapability.CenterRosterManage);
    }

    private static async Task<IResult> ListAsync(string centerRef, string doctorRef, HttpContext context,
        NpgsqlDataSource db, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        if (!ValidText(centerRef, 256) || (doctorRef != "" && !ValidText(doctorRef, 256)))
            return Results.BadRequest(new { code = "INVALID_DEPARTMENT_SCOPE" });
        var after = "";
        if (context.Request.Query.Count != 0)
        {
            if (context.Request.Query.Count != 1 || !context.Request.Query.TryGetValue("after", out var values)
                || values.Count != 1 || !ValidText(values[0], 256))
                return Results.BadRequest(new { code = "INVALID_DEPARTMENT_CURSOR" });
            after = values[0]!;
        }

        await using var connection = await db.OpenConnectionAsync(ct);
        await using var command = new NpgsqlCommand("""
            SELECT DISTINCT ON (department_ref)
                department_ref,revision,display_name,assigned
            FROM taranom_center_department_draft_event
            WHERE center_ref=@center AND doctor_ref=@doctor AND department_ref>@after
            ORDER BY department_ref,revision DESC LIMIT 26
            """, connection);
        command.Parameters.AddWithValue("center", centerRef);
        command.Parameters.AddWithValue("doctor", doctorRef);
        command.Parameters.AddWithValue("after", after);
        var departments = new List<object>();
        var refs = new List<string>();
        await using var reader = await command.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            var departmentRef = reader.GetString(0);
            var revision = reader.GetInt64(1);
            refs.Add(departmentRef);
            if (doctorRef == "")
                departments.Add(new { departmentRef, revision, displayName = reader.GetString(2),
                    verificationState = "UNVERIFIED_DRAFT" });
            else
                departments.Add(new { departmentRef, revision, assigned = reader.GetBoolean(3),
                    verificationState = "UNVERIFIED_DRAFT" });
        }

        var nextAfter = departments.Count > 25 ? refs[24] : null;
        return doctorRef == ""
            ? Results.Ok(new { centerRef, departments = departments.Take(25).ToArray(), nextAfter })
            : Results.Ok(new { centerRef, doctorRef, departments = departments.Take(25).ToArray(), nextAfter });
    }

    private static async Task<IResult> WriteAsync(string centerRef, string departmentRef, string doctorRef,
        Guid requestId, long expectedRevision, string? displayName, bool? assigned, HttpContext context,
        NpgsqlDataSource db, CancellationToken ct)
    {
        context.Response.Headers.CacheControl = "no-store";
        var actor = Identity(context);
        if (actor is null) return Results.Forbid();
        if (!ValidText(centerRef, 256) || !ValidText(departmentRef, 256)
            || (doctorRef != "" && !ValidText(doctorRef, 256))
            || (doctorRef == "" && assigned is not null) || (doctorRef != "" && assigned is null)
            || requestId == Guid.Empty || expectedRevision < 0 || expectedRevision == long.MaxValue
            || context.Request.Query.Count != 0)
            return Results.BadRequest(new { code = "INVALID_DEPARTMENT_DRAFT_COMMAND" });

        var fingerprint = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(
            new { centerRef, departmentRef, doctorRef, expectedRevision, displayName, assigned }))));
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);

        // Serialize with the existing center doctor draft writer; hold the current authorization until commit.
        await using (var gate = new NpgsqlCommand(
            "SELECT pg_advisory_xact_lock(hashtextextended(@key,0))", connection, tx))
        {
            gate.Parameters.AddWithValue("key", "directory-draft\n" + centerRef);
            await gate.ExecuteNonQueryAsync(ct);
        }
        await using (var canonical = new NpgsqlCommand(
            "SELECT 1 FROM taranom_canonical_center WHERE center_ref=@center FOR SHARE", connection, tx))
        {
            canonical.Parameters.AddWithValue("center", centerRef);
            if (await canonical.ExecuteScalarAsync(ct) is null)
                return Results.NotFound(new { code = "CENTER_NOT_ADMIN_DEFINED" });
        }
        await using (var grant = new NpgsqlCommand("""
            SELECT 1 FROM taranom_panel_access_grant
            WHERE issuer=@issuer AND subject=@subject AND scope_ref=@center
              AND capability='CenterRosterManage' AND grant_state='active'
              AND subject_mapping_current AND permission_version_current AND grant_not_revoked AND audit_ready
            FOR SHARE
            """, connection, tx))
        {
            BindActor(grant, actor.Value);
            grant.Parameters.AddWithValue("center", centerRef);
            if (await grant.ExecuteScalarAsync(ct) is null) return Results.Forbid();
        }
        await using (var replay = new NpgsqlCommand("""
            SELECT fingerprint,revision FROM taranom_center_department_draft_event
            WHERE center_ref=@center AND actor_issuer=@issuer AND actor_subject=@subject AND request_id=@request
            """, connection, tx))
        {
            BindActor(replay, actor.Value);
            replay.Parameters.AddWithValue("center", centerRef);
            replay.Parameters.AddWithValue("request", requestId);
            await using var reader = await replay.ExecuteReaderAsync(ct);
            if (await reader.ReadAsync(ct))
                return reader.GetString(0) != fingerprint
                    ? Results.Conflict(new { code = "DEPARTMENT_DRAFT_REPLAY_CONFLICT" })
                    : Results.Ok(new { outcome = "Replayed", revision = reader.GetInt64(1),
                        verificationState = "UNVERIFIED_DRAFT" });
        }

        if (doctorRef != "")
        {
            await using var exists = new NpgsqlCommand("""
                SELECT EXISTS (SELECT 1 FROM taranom_center_doctor_draft
                    WHERE center_ref=@center AND doctor_ref=@doctor)
                AND EXISTS (SELECT 1 FROM taranom_center_department_draft_event
                    WHERE center_ref=@center AND department_ref=@department AND doctor_ref='')
                """, connection, tx);
            BindTarget(exists, centerRef, departmentRef, doctorRef);
            if (await exists.ExecuteScalarAsync(ct) is not true)
                return Results.NotFound(new { code = "DEPARTMENT_OR_DOCTOR_DRAFT_NOT_FOUND" });
        }

        long current = 0;
        bool? currentAssignment = null;
        await using (var read = new NpgsqlCommand("""
            SELECT revision,assigned FROM taranom_center_department_draft_event
            WHERE center_ref=@center AND department_ref=@department AND doctor_ref=@doctor
            ORDER BY revision DESC LIMIT 1
            """, connection, tx))
        {
            BindTarget(read, centerRef, departmentRef, doctorRef);
            await using var reader = await read.ExecuteReaderAsync(ct);
            if (await reader.ReadAsync(ct))
            {
                current = reader.GetInt64(0);
                currentAssignment = reader.IsDBNull(1) ? null : reader.GetBoolean(1);
            }
        }
        if (current != expectedRevision)
            return Results.Conflict(new { code = "DEPARTMENT_DRAFT_STALE_REVISION", revision = current });
        if (assigned is not null && (currentAssignment == assigned || (current == 0 && !assigned.Value)))
            return Results.Conflict(new { code = "DEPARTMENT_DRAFT_NO_ASSIGNMENT_CHANGE" });

        var next = checked(current + 1);
        await using (var save = new NpgsqlCommand("""
            INSERT INTO taranom_center_department_draft_event
                (center_ref,department_ref,doctor_ref,revision,display_name,assigned,
                 actor_issuer,actor_subject,request_id,fingerprint)
            VALUES (@center,@department,@doctor,@revision,@name,@assigned,@issuer,@subject,@request,@fingerprint)
            """, connection, tx))
        {
            BindTarget(save, centerRef, departmentRef, doctorRef);
            BindActor(save, actor.Value);
            save.Parameters.AddWithValue("revision", next);
            save.Parameters.AddWithValue("name", NpgsqlDbType.Text, (object?)displayName ?? DBNull.Value);
            save.Parameters.AddWithValue("assigned", NpgsqlDbType.Boolean, (object?)assigned ?? DBNull.Value);
            save.Parameters.AddWithValue("request", requestId);
            save.Parameters.AddWithValue("fingerprint", fingerprint);
            await save.ExecuteNonQueryAsync(ct);
        }
        await tx.CommitAsync(ct);
        return Results.Ok(new { outcome = "Applied", revision = next, verificationState = "UNVERIFIED_DRAFT" });
    }

    private static void BindTarget(NpgsqlCommand command, string centerRef, string departmentRef, string doctorRef)
    {
        command.Parameters.AddWithValue("center", centerRef);
        command.Parameters.AddWithValue("department", departmentRef);
        command.Parameters.AddWithValue("doctor", doctorRef);
    }

    private static (string Issuer, string Subject)? Identity(HttpContext context)
    {
        var issuer = context.User.FindFirst("iss")?.Value;
        var subject = context.User.FindFirst("sub")?.Value;
        return ValidText(issuer, 512) && ValidText(subject, 256) ? (issuer!, subject!) : null;
    }

    private static void BindActor(NpgsqlCommand command, (string Issuer, string Subject) actor)
    {
        command.Parameters.AddWithValue("issuer", actor.Issuer);
        command.Parameters.AddWithValue("subject", actor.Subject);
    }

    private static bool ValidText(string? value, int max) =>
        value is { Length: > 0 } && value.Length <= max && !string.IsNullOrWhiteSpace(value)
        && !value.Any(char.IsControl);
}
