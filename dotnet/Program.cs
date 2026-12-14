using System.Text.Json;
using Json.Schema;

using var resource = typeof(Program).Assembly.GetManifestResourceStream("user.v1.json")!;
using var reader = new StreamReader(resource);
var schema = JsonSchema.FromText(reader.ReadToEnd());
using var input = JsonDocument.Parse(Console.OpenStandardInput());
var result = schema.Evaluate(input.RootElement);
if (!result.IsValid) return 1;
Console.WriteLine(input.RootElement.GetRawText());
return 0;
