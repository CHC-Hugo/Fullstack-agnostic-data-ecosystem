using System.Net;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Storage;

var builder = WebApplication.CreateBuilder(args);
builder.Logging.ClearProviders();
builder.WebHost.ConfigureKestrel(options => options.Listen(IPAddress.Loopback, 0));
builder.Services.AddControllers();

var name = $"fae_test_{Guid.NewGuid():N}";
var sqlServer = Environment.GetEnvironmentVariable("FAE_TEST_SQLSERVER");
if (string.IsNullOrEmpty(sqlServer))
{
    var file = Path.Combine(Path.GetTempPath(), name + ".db");
    builder.Services.AddDbContext<FixtureDb>(o => o.UseSqlite($"Data Source={file};Pooling=False"));
}
else
{
    var connection = new SqlConnectionStringBuilder(sqlServer) { InitialCatalog = name, Pooling = false };
    if (!string.IsNullOrEmpty(connection.AttachDBFilename) || !string.IsNullOrEmpty(connection.FailoverPartner))
        throw new InvalidOperationException("Use a dedicated test instance without attached files or failover.");
    builder.Services.AddDbContext<FixtureDb>(o => o.UseSqlServer(connection.ConnectionString));
}
await using var app = builder.Build();
app.MapControllers();
app.MapGet("/minimal/{resource}/{id}", Responses.Read);

await using var scope = app.Services.CreateAsyncScope();
var db = scope.ServiceProvider.GetRequiredService<FixtureDb>();
var creator = db.GetService<IRelationalDatabaseCreator>();
// Only enter the cleanup block after creating our own unique database.
await creator.CreateAsync();
try
{
    await creator.CreateTablesAsync();
    await db.Seed();
    await app.StartAsync();
    var provider = db.Database.ProviderName!.Split('.').Last();
    Console.WriteLine($"{provider}:{new Uri(app.Urls.Single()).Port}");
    // The verifier owns stdin. EOF releases the server and its isolated database.
    await Console.In.ReadLineAsync(app.Lifetime.ApplicationStopping);
}
finally
{
    try { await app.StopAsync(); }
    finally { await creator.DeleteAsync(); }
}
