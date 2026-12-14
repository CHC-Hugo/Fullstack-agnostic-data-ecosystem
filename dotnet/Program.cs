using System.Text.Json;
using Json.Schema;

if (args is not ["user" or "order"])
{
    Console.Error.WriteLine("Usage: Fae.Contracts <user|order> < response.json");
    return 2;
}
try
{
    using var input = JsonDocument.Parse(Console.OpenStandardInput(),
        new JsonDocumentOptions { AllowDuplicateProperties = false });
    var error = Contracts.Validate(args[0], input.RootElement);
    if (error != null)
    {
        Console.Error.WriteLine(JsonSerializer.Serialize(error, JsonSerializerOptions.Web));
        return 1;
    }
    Console.WriteLine(input.RootElement.GetRawText());
    return 0;
}
catch (JsonException ex)
{
    Console.Error.WriteLine(JsonSerializer.Serialize(new {
        code = "FAE001", message = "Invalid JSON", line = ex.LineNumber + 1,
        byteColumn = ex.BytePositionInLine + 1, help = "Send one JSON value with unique property names."
    }));
    return 2;
}
