using System.Text.Json.Serialization;
using Npgsql;
using NpgsqlTypes;

namespace Taranom.Appointments.Api;

// An owner-created planning receipt, not a submitted/approved membership or a payment.
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record MembershipPreparationCommand(Guid RequestId, long ExpectedProfileRevision);
public sealed record MembershipPreparationDraft(Guid RequestId, long ProfileRevision, DateTimeOffset CreatedAt);

internal static class MemberMembershipPreparationEndpoints
{
    internal static void MapMemberMembershipPreparationEndpoints(this WebApplication app, string policy)
    {
        app.MapGet("/api/v1/me/membership-preparation", async
            (HttpContext context, NpgsqlDataSource db, CancellationToken ct) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            var owner = Owner(context);
            if (owner is null) return Results.Forbid();
            Guid? requestId = null;
            if (context.Request.Query.Count != 0)
            {
                if (context.Request.Query.Count != 1 ||
                    !context.Request.Query.TryGetValue("requestId", out var values) ||
                    values.Count != 1 || !Guid.TryParseExact(values[0], "D", out var id) || id == Guid.Empty)
                    return Results.BadRequest(new { code = "INVALID_PREPARATION_SELECTOR" });
                requestId = id;
            }
            await using var connection = await db.OpenConnectionAsync(ct);
            // One statement, one snapshot, including the currently stored profile revision.
            await using var read = new NpgsqlCommand("""
                SELECT COALESCE(p.revision,0),d.request_id,d.profile_revision,d.created_at
                FROM (SELECT @issuer AS issuer,@subject AS subject) o
                LEFT JOIN taranom_member_profile p USING (issuer,subject)
                LEFT JOIN LATERAL (
                    SELECT request_id,profile_revision,created_at
                    FROM taranom_member_membership_preparation
                    WHERE issuer=o.issuer AND subject=o.subject AND (@request IS NULL OR request_id=@request)
                    ORDER BY sequence_no DESC LIMIT 1
                ) d ON true
                """, connection);
            Bind(read, owner.Value);
            read.Parameters.AddWithValue("request", NpgsqlDbType.Uuid, (object?)requestId ?? DBNull.Value);
            await using var reader = await read.ExecuteReaderAsync(ct);
            if (!await reader.ReadAsync(ct)) throw new InvalidOperationException("Preparation snapshot unavailable.");
            return Results.Ok(new { currentProfileRevision = reader.GetInt64(0),
                draft = reader.IsDBNull(1) ? null : Read(reader, 1) });
        }).RequireAuthorization(policy);

        app.MapPost("/api/v1/me/membership-preparation", async
            (MembershipPreparationCommand input, HttpContext context, NpgsqlDataSource db, CancellationToken ct) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            var owner = Owner(context);
            if (owner is null) return Results.Forbid();
            if (context.Request.Query.Count != 0 || input.RequestId == Guid.Empty || input.ExpectedProfileRevision <= 0)
                return Results.BadRequest(new { code = "INVALID_PREPARATION_COMMAND" });
            await using var connection = await db.OpenConnectionAsync(ct);
            await using var transaction = await connection.BeginTransactionAsync(ct);
            // Same lock as the profile writer: the receipt pins the exact stored revision.
            await using (var gate = new NpgsqlCommand(
                "SELECT pg_advisory_xact_lock(hashtextextended(@identity, 0))", connection, transaction))
            {
                gate.Parameters.AddWithValue("identity", $"member-profile\n{owner.Value.Issuer}\n{owner.Value.Subject}");
                await gate.ExecuteNonQueryAsync(ct);
            }
            await using (var replay = new NpgsqlCommand("""
                SELECT request_id,profile_revision,created_at
                FROM taranom_member_membership_preparation
                WHERE issuer=@issuer AND subject=@subject AND request_id=@request
                """, connection, transaction))
            {
                Bind(replay, owner.Value);
                replay.Parameters.AddWithValue("request", input.RequestId);
                await using var reader = await replay.ExecuteReaderAsync(ct);
                if (await reader.ReadAsync(ct))
                {
                    var existing = Read(reader, 0);
                    if (existing.ProfileRevision != input.ExpectedProfileRevision)
                        return Results.Conflict(new { code = "PREPARATION_REQUEST_CONFLICT" });
                    return Results.Ok(new { outcome = "Replayed", draft = existing });
                }
            }
            await using (var revision = new NpgsqlCommand("""
                SELECT revision FROM taranom_member_profile WHERE issuer=@issuer AND subject=@subject
                """, connection, transaction))
            {
                Bind(revision, owner.Value);
                var value = await revision.ExecuteScalarAsync(ct);
                var current = value is long stored ? stored : 0L;
                if (current != input.ExpectedProfileRevision)
                    return Results.Conflict(new { code = "PREPARATION_PROFILE_CHANGED", currentProfileRevision = current });
            }
            MembershipPreparationDraft? created = null;
            await using (var save = new NpgsqlCommand("""
                INSERT INTO taranom_member_membership_preparation (issuer,subject,request_id,profile_revision)
                VALUES (@issuer,@subject,@request,@revision)
                ON CONFLICT (issuer,subject,profile_revision) DO NOTHING
                RETURNING request_id,profile_revision,created_at
                """, connection, transaction))
            {
                Bind(save, owner.Value);
                save.Parameters.AddWithValue("request", input.RequestId);
                save.Parameters.AddWithValue("revision", input.ExpectedProfileRevision);
                await using var reader = await save.ExecuteReaderAsync(ct);
                if (await reader.ReadAsync(ct)) created = Read(reader, 0);
            }
            if (created is null)
                return Results.Conflict(new { code = "PREPARATION_ALREADY_RECORDED" });
            await transaction.CommitAsync(ct);
            return Results.Ok(new { outcome = "Applied", draft = created });
        }).RequireAuthorization(policy);
    }

    private static MembershipPreparationDraft Read(NpgsqlDataReader reader, int offset) =>
        new(reader.GetGuid(offset), reader.GetInt64(offset + 1), reader.GetFieldValue<DateTimeOffset>(offset + 2));

    private static (string Issuer, string Subject)? Owner(HttpContext context)
    {
        var issuer = context.User.FindFirst("iss")?.Value;
        var subject = context.User.FindFirst("sub")?.Value;
        if (string.IsNullOrWhiteSpace(issuer) || string.IsNullOrWhiteSpace(subject) ||
            issuer.Length > 512 || subject.Length > 256 || issuer.Any(char.IsControl) || subject.Any(char.IsControl))
            return null;
        return (issuer, subject);
    }

    private static void Bind(NpgsqlCommand command, (string Issuer, string Subject) owner)
    {
        command.Parameters.AddWithValue("issuer", owner.Issuer);
        command.Parameters.AddWithValue("subject", owner.Subject);
    }
}
