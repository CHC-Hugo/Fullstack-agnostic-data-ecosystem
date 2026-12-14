using System.Text.Json;
using Json.Schema;

if (args is not ["user" or "order"])
{
    Console.Error.WriteLine("Usage: Fae.Contracts <user|order> < response.json");
    return 2;
}
using var resource = typeof(Program).Assembly.GetManifestResourceStream($"{args[0]}.v1.json")!;
using var reader = new StreamReader(resource);
var schema = JsonSchema.FromText(reader.ReadToEnd());
using var input = JsonDocument.Parse(Console.OpenStandardInput());
var result = schema.Evaluate(input.RootElement, new EvaluationOptions { OutputFormat = OutputFormat.Hierarchical });
if (!result.IsValid)
{
    Console.Error.WriteLine(JsonSerializer.Serialize(result));
    return 1;
}
Console.WriteLine(input.RootElement.GetRawText());
return 0;
