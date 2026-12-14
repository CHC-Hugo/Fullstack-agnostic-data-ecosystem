using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

[ApiController]
[Route("controllers")]
public sealed class EntitiesController(FixtureDb db) : ControllerBase
{
    [HttpGet("{resource}/{id}")]
    public Task<IResult> Read(string resource, string id, CancellationToken token) =>
        Responses.Read(resource, id, db, token);
}

public static class Responses
{
    public static async Task<IResult> Read(string resource, string id, FixtureDb db, CancellationToken token)
    {
        if (resource is not ("users" or "orders")) return Results.NotFound();
        var entity = resource == "users" ? "user" : "order";
        var prefix = entity.ToUpperInvariant();
        var row = await db.Documents.AsNoTracking()
            .SingleOrDefaultAsync(d => d.Resource == resource && d.Id == id, token);
        if (row == null) return Results.NotFound(new { code = $"{prefix}_NOT_FOUND" });

        using var json = JsonDocument.Parse(row.Payload);
        var diagnostic = Contracts.Validate(entity, json.RootElement);
        return diagnostic == null
            ? Results.Json(json.RootElement.Clone())
            : Results.Json(new { code = $"INVALID_{prefix}_RAW", diagnostic }, statusCode: 500);
    }
}
