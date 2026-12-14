using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.Data.SqlClient;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace Fae.Blazor;

internal static class Crud
{
    // Local integration fixture. Every process owns a fresh database.
    internal static void Map(WebApplication app, string entity)
    {
        var resource = entity + "s";
        var code = entity.ToUpperInvariant();
        var group = app.MapGroup("/" + resource);
        IResult Missing() => Results.NotFound(new { code = code + "_NOT_FOUND" });
        IResult Invalid(Diagnostic? diagnostic = null) =>
            Results.UnprocessableEntity(new { code = $"INVALID_{code}_RAW", diagnostic });
        IQueryable<Document> Rows(FixtureDb db, string id) =>
            db.Documents.Where(row => row.Resource == resource && row.Id == id);

        group.MapGet("/{id}", async (FixtureDb db, string id, CancellationToken token) =>
        {
            var row = await Rows(db, id).AsNoTracking().SingleOrDefaultAsync(token);
            return row == null ? Missing() : Results.Content(row.Payload, "application/json");
        });

        group.MapPost("", async (FixtureDb db, JsonElement body, CancellationToken token) =>
        {
            if (Contracts.Validate(entity, body) is { } diagnostic) return Invalid(diagnostic);
            var id = body.GetProperty("id").GetString()!;
            if (!Regex.IsMatch(id, @"\A[A-Za-z0-9_-]{1,64}\z")) return Invalid();
            db.Documents.Add(new Document(resource, id, body.GetRawText()));
            try
            {
                await db.SaveChangesAsync(token);
                return Results.Created($"/{resource}/{id}", body);
            }
            catch (DbUpdateException error) when (error.InnerException is
                SqlException { Number: 2627 or 2601 } or SqliteException { SqliteExtendedErrorCode: 1555 or 2067 })
            {
                return Results.Conflict(new { code = code + "_CONFLICT" });
            }
        });

        group.MapPatch("/{id}", async (FixtureDb db, string id, JsonElement body, CancellationToken token) =>
        {
            var row = await Rows(db, id).AsNoTracking().SingleOrDefaultAsync(token);
            if (row == null) return Missing();
            if (body.ValueKind != JsonValueKind.Object || !body.EnumerateObject().Any()) return Invalid();
            var merged = JsonNode.Parse(row.Payload)!.AsObject();
            foreach (var property in body.EnumerateObject())
            {
                if (property.Name == "id") return Invalid();
                merged[property.Name] = JsonNode.Parse(property.Value.GetRawText());
            }
            var next = JsonSerializer.SerializeToElement(merged);
            if (Contracts.Validate(entity, next) is { } diagnostic) return Invalid(diagnostic);
            var payload = next.GetRawText();
            var count = await Rows(db, id).ExecuteUpdateAsync(update => update.SetProperty(x => x.Payload, payload), token);
            return count == 0 ? Missing() : Results.Json(next);
        });

        group.MapDelete("/{id}", async (FixtureDb db, string id, CancellationToken token) =>
            await Rows(db, id).ExecuteDeleteAsync(token) == 0 ? Missing() : Results.NoContent());
    }
}
