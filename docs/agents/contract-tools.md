# Local contract tools for coding agents

Run `npm ci` and `npm run build -w @faehq/verify` at the repository root and install `python/requirements.txt` in
a virtual environment. Use the following stdio settings in a local MCP client.
Replace both paths with absolute paths for this checkout. Node must be on PATH.

```json
{
  "mcpServers": {
    "fae": {
      "command": "/path/to/repo/.venv/bin/python",
      "args": ["/path/to/repo/python/fae_mcp.py"]
    }
  }
}
```

Windows uses `.venv/Scripts/python.exe`. Running `python python/verify_mcp.py`
starts a temporary client and server, checks the six tools and closes them.
The test does not register a server or modify client settings.

## Example task

> Check a proposed change to OrderRaw. Read the v1 schema, change the type
> of items[].cents to string in a copy, and compare it with v1. Report the
> affected field and check a sample response against the original contract.

1. Call `get_contract` with `{"name":"order"}`. Keep the baseline unchanged.
2. Pass the changed schema object as `candidate` to `compare_contract` with
   `name` set to `order`. A reusable Node worker runs the CLI comparison rules. Expect
   `breaking` and the path `$.items[].cents`. Treat `review` as inconclusive.
3. Call `validate_response` with the sample below. The result should point to
   `$.items[0].cents`. Use synthetic data and keep customer payloads out of prompts.

```json
{"name":"order","payload":{"id":"1","items":[{"sku":"A","cents":"99"}]}}
```

The server reads only the tracked User and Order v1 baselines. It accepts
JSON objects and launches a fixed local comparison command. It cannot run
arbitrary test commands, change baselines, query a database or deploy code.
A compatible schema still requires behavior checks for units and business rules.

## Verify a repair

For a larger change, call `draft_scenario` with a synthetic known-good
trace. Review each generated expectation and supply action inputs before
committing a new specification. Pass independent observations to
`verify_change` alongside the old and new schemas and consumer manifest.
Review the returned `impact`, `missing`, `uncovered` and `checks` fields.
See [the local equivalent](../toolchain.md#verify-observations) for the input format.
Use synthetic data only. The draft contains the values in the supplied trace.

Pass the [selection scenario](../../contracts/behavior/switch-user.json) as
`spec` and synthetic observations as `trace` to `verify_behavior`.
The worker checks aliases in memory. On `repairable`, inspect the proposed
`mapping`, apply it in the application mapper, then capture new observations
and require `passed` without projecting the trace. On `failed`, inspect
`diagnostics` and correct the reported step. On `review`, resolve invalid
input or split an oversized scenario. The worker limits requests to 1 MiB.
Run [the external replay](../behavior-verification.md) for an executable example.
