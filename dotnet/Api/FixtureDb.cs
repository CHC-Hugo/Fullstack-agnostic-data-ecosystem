using System.Text.Json;
using Microsoft.EntityFrameworkCore;

public sealed record Document(string Resource, string Id, string Payload);

public sealed class FixtureDb(DbContextOptions<FixtureDb> options) : DbContext(options)
{
    public DbSet<Document> Documents => Set<Document>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        var doc = model.Entity<Document>();
        doc.HasKey(x => new { x.Resource, x.Id });
        doc.Property(x => x.Resource).HasMaxLength(16);
        doc.Property(x => x.Id).HasMaxLength(128);
        if (Database.IsSqlServer())
            doc.Property(x => x.Id).UseCollation("Latin1_General_100_BIN2");
    }

    public async Task Seed()
    {
        void AddRow(string resource, string id, object payload) =>
            Documents.Add(new Document(resource, id, JsonSerializer.Serialize(payload)));

        // Intentionally malformed records exercise the provider's response boundary.
        AddRow("users", "1", new { id = "1", user_name = "小華", email_address = "1@example.com" });
        AddRow("users", "extra", new { id = "extra", user_name = "小華", email_address = "extra@example.com", locale = "zh-TW" });
        AddRow("users", "renamed", new { id = "renamed", user_name = "小華", email = "renamed@example.com" });
        AddRow("users", "wrong", new { id = 42, user_name = "小華", email_address = "wrong@example.com" });
        AddRow("orders", "1", new { id = "1", items = new[] { new { sku = "茶", cents = 125 }, new { sku = "B", cents = 50 } } });
        AddRow("orders", "wrong", new { id = "wrong", items = new[] { new { sku = "茶", cents = "125" } } });
        await SaveChangesAsync();
    }
}
