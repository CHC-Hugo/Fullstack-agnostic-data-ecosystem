using System.Net;
using Fae.Blazor;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Storage;

var spring = new Uri(Environment.GetEnvironmentVariable("FAE_SPRING_URL")
    ?? throw new InvalidOperationException("Provide the local Spring Boot URL."));
if (!spring.IsLoopback || spring.Scheme != "http")
    throw new InvalidOperationException("Expected a loopback HTTP server.");
var builder = WebApplication.CreateBuilder(args);
builder.Logging.ClearProviders();
builder.WebHost.ConfigureKestrel(options => options.Listen(IPAddress.Loopback, 0));
builder.Services.AddRazorComponents().AddInteractiveServerComponents();
builder.Services.AddHttpClient("spring", client =>
{
    client.BaseAddress = spring;
    client.Timeout = TimeSpan.FromSeconds(10);
}).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });

var name = $"fae_crud_{Guid.NewGuid():N}";
var sql = Environment.GetEnvironmentVariable("FAE_TEST_SQLSERVER");
if (string.IsNullOrWhiteSpace(sql))
{
    var file = Path.Combine(Path.GetTempPath(), name + ".db");
    builder.Services.AddDbContext<FixtureDb>(options => options.UseSqlite($"Data Source={file};Pooling=False"));
}
else
{
    var target = new SqlConnectionStringBuilder(sql) { InitialCatalog = name, Pooling = false };
    if (target.AttachDBFilename.Length > 0 || target.FailoverPartner.Length > 0)
        throw new InvalidOperationException("Use a dedicated SQL Server test instance.");
    builder.Services.AddDbContext<FixtureDb>(options => options.UseSqlServer(target.ConnectionString));
}

await using var app = builder.Build();
app.UseAntiforgery();
Crud.Map(app, "user");
Crud.Map(app, "order");
app.MapStaticAssets();
app.MapRazorComponents<App>().AddInteractiveServerRenderMode();
await using var scope = app.Services.CreateAsyncScope();
var db = scope.ServiceProvider.GetRequiredService<FixtureDb>();
var creator = db.GetService<IRelationalDatabaseCreator>();
await creator.CreateAsync();
try
{
    await creator.CreateTablesAsync();
    await app.StartAsync();
    Console.WriteLine(db.Database.ProviderName);
    Console.WriteLine($"FAE_PORT={new Uri(app.Urls.Single()).Port}");
    await Console.In.ReadLineAsync(app.Lifetime.ApplicationStopping);
}
finally
{
    try { await app.StopAsync(); }
    finally { await creator.DeleteAsync(); }
}
