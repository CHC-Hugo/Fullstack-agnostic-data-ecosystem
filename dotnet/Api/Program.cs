using System.Net;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
builder.Logging.ClearProviders();
builder.WebHost.ConfigureKestrel(options => options.Listen(IPAddress.Loopback, 0));
builder.Services.AddControllers();

var file = Path.Combine(Path.GetTempPath(), $"fae-{Guid.NewGuid():N}.db");
builder.Services.AddDbContext<FixtureDb>(o => o.UseSqlite($"Data Source={file};Pooling=False"));
await using var app = builder.Build();
app.MapControllers();
app.MapGet("/minimal/{resource}/{id}", Responses.Read);

await using var scope = app.Services.CreateAsyncScope();
var db = scope.ServiceProvider.GetRequiredService<FixtureDb>();
if (!await db.Database.EnsureCreatedAsync())
    throw new InvalidOperationException("Expected a new fixture database.");
try
{
    await db.Seed();
    await app.StartAsync();
    Console.WriteLine(new Uri(app.Urls.Single()).Port);
    // The verifier owns stdin. EOF releases the server and its isolated database.
    await Console.In.ReadLineAsync(app.Lifetime.ApplicationStopping);
}
finally
{
    await app.StopAsync();
    await db.Database.EnsureDeletedAsync();
}
