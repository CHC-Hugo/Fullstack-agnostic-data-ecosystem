using System.Text.Json;
using Json.Schema;

if (args is not (["user" or "order"] or ["--schema", _]))
{
    Console.Error.WriteLine("Usage: Fae.Contracts (user|order|--schema local.json) < response.json");
    return 2;
}
try
{
    using var input = JsonDocument.Parse(Console.OpenStandardInput(),
        new JsonDocumentOptions { AllowDuplicateProperties = false });
    Diagnostic? error;
    if (args[0] == "--schema")
    {
        try
        {
            var validate = Contracts.Compile(File.ReadAllText(args[1]));
            error = validate(input.RootElement);
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            Console.Error.WriteLine(JsonSerializer.Serialize(new {
                code = "FAE100", message = "Could not evaluate local contract", file = args[1],
                help = "Check the file path and use a trusted object schema exported with contract:export."
            }));
            return 2;
        }
    }
    else error = Contracts.Validate(args[0], input.RootElement);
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
