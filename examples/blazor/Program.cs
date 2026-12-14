using System.Net;
using Fae.Blazor;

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

await using var app = builder.Build();
app.UseAntiforgery();
app.MapStaticAssets();
app.MapRazorComponents<App>().AddInteractiveServerRenderMode();
await app.StartAsync();
Console.WriteLine($"FAE_PORT={new Uri(app.Urls.Single()).Port}");
await Console.In.ReadLineAsync(app.Lifetime.ApplicationStopping);
await app.StopAsync();
