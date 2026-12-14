using System.Text.Json;
using Json.Schema;

public sealed record Diagnostic(string Code, string Message, string Path, string Expected, string Actual, string Help);

public static class Contracts
{
    private static readonly Lazy<Contract> User = new(() => Load("user"));
    private static readonly Lazy<Contract> Order = new(() => Load("order"));
    private sealed record Contract(JsonSchema Schema, JsonElement Definition);

    private static Contract Load(string name)
    {
        using var stream = typeof(Contracts).Assembly.GetManifestResourceStream($"{name}.v1.json")!;
        using var reader = new StreamReader(stream);
        var text = reader.ReadToEnd();
        return new(JsonSchema.FromText(text), JsonSerializer.Deserialize<JsonElement>(text));
    }

    public static Diagnostic? Validate(string name, JsonElement payload)
    {
        var contract = name switch {
            "user" => User.Value,
            "order" => Order.Value,
            _ => throw new ArgumentException("Choose user or order.", nameof(name))
        };
        return Evaluate(contract, name, payload);
    }

    public static Func<JsonElement, Diagnostic?> Compile(string text)
    {
        var definition = JsonSerializer.Deserialize<JsonElement>(text);
        if (definition.ValueKind != JsonValueKind.Object || !definition.TryGetProperty("type", out var type)
            || type.GetString() != "object")
            throw new ArgumentException("Expected an exported entity object schema.");
        var contract = new Contract(JsonSchema.FromText(text), definition);
        return payload => Evaluate(contract, "entity", payload);
    }

    private static Diagnostic? Evaluate(Contract contract, string name, JsonElement payload)
    {
        var result = contract.Schema.Evaluate(payload, new EvaluationOptions { OutputFormat = OutputFormat.Hierarchical });
        if (result.IsValid) return null;

        // Follow the failing instance rather than parsing localized validator messages.
        while (result.Details?.FirstOrDefault(child => !child.IsValid) is { } failure)
            result = failure;

        var definition = contract.Definition;
        var path = "$";
        foreach (var segment in result.InstanceLocation.ToString().Split('/').Skip(1))
        {
            var part = segment.Replace("~1", "/").Replace("~0", "~");
            if (payload.ValueKind == JsonValueKind.Array)
            {
                payload = payload[int.Parse(part)];
                definition = definition.GetProperty("items");
                path += $"[{part}]";
            }
            else
            {
                payload = payload.GetProperty(part);
                definition = definition.GetProperty("properties").GetProperty(part);
                path += "." + part;
            }
        }
        if (result.Errors?.ContainsKey("required") == true)
        {
            foreach (var key in definition.GetProperty("required").EnumerateArray())
            {
                var field = key.GetString()!;
                if (payload.TryGetProperty(field, out _)) continue;
                definition = definition.GetProperty("properties").GetProperty(field);
                path += "." + field;
                payload = default;
                break;
            }
        }
        var actual = payload.ValueKind switch {
            JsonValueKind.Undefined => "missing",
            JsonValueKind.True or JsonValueKind.False => "boolean",
            _ => payload.ValueKind.ToString().ToLowerInvariant()
        };
        var expected = definition.TryGetProperty("type", out var type) ? type.GetString()! : "declared shape";
        if (result.Errors != null && !result.Errors.ContainsKey("type") && actual != "missing")
            expected = "a value satisfying " + result.Errors.Keys.FirstOrDefault();
        return new("FAE110", $"Invalid {name} response", path, expected, actual,
            $"Return {path} as {expected} from the provider before mapping the entity.");
    }
}
