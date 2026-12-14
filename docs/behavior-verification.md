# Behavior verification

Run `npm ci`, `npm run build` and `npm run verify:behavior` from the root
with Node 22.13 or newer. The check runs a selection through the SDK and
a standalone [HTTP client](../examples/external/app.mjs) copied outside
the workspace. It checks a stale result, detects a renamed field, writes
a verified mapping into a temporary directory and starts a new application
process that consumes the mapping. The final comparison uses the original
scenario and reference with no runner-side field changes.

## Capture and compare

Run the [two commands in the README](../README.md#compare-two-implementations) after building.
Use [this action list](../examples/behavior/switch-user.actions.json) to
describe an existing test without writing expectations first. Each step
selects scalar leaves by dotted identifier path. Select `data` when it
should be null and `data.id` when a user should be present. Arrays and whole
objects cannot be captured as leaves. For those cases use a handwritten spec.

Capture starts two fresh processes. Each has 15 seconds to run the actions
and dispose the adapter. Both observations must agree. A successful capture
creates a new draft and exits 0. Existing files are protected. Inspect the
actions, inputs, revision, fixture and proposed expectations before approving.
The review flag documents a human decision. Enforce review in version control.

Pair comparison uses fresh processes with the same inputs. The adapter is
responsible for resetting external state and supplying the named fixture.
The report compares each run with the reviewed specification and the two
runs with each other. Exit 0 requires all three checks to pass. Exit 1 means
drift. Exit 2 requires review, including missing observations, adapter crashes
and unapproved drafts. The replay array contains the command and arguments.

Only run trusted code. Child processes inherit the environment and can access
local files. Adapter output is suppressed, but inputs and selected fields
are stored in the draft. Use synthetic fixtures and never select sensitive
values. The example deliberately excludes email, so it cannot detect email
renames. Use the full specification below to check those.

Missing observations or malformed rows require review (exit 2).
A complete observation with a missing expected state field is drift (exit 1).

## Verify another application

Run `npm pack -w @faehq/verify` in the workspace. Install the resulting tarball
with `npm install -D /path/to/faehq-verify-0.1.0.tgz` in the test project.
Use `npx fae-verify` there in place of `node packages/verify/cli.mjs`.
The application needs no SDK. A client written in any language can record JSON.

```sh
node packages/verify/cli.mjs --spec contracts/behavior/switch-user.json --trace examples/behavior/reference.json
node packages/verify/cli.mjs --spec contracts/behavior/switch-user.json --trace examples/behavior/stale.json --json
```

The second command intentionally exits 1. Step 3 still exposes the previous
user. A consumer should clear data on selection before the next response arrives.

The [v1 scenario](../contracts/behavior/switch-user.json) follows the
[behavior schema](../packages/verify/behavior.schema.json). Each step
names an action, optional input and a nonempty expectation. Record one
`{"action":"select","state":{"status":"loading","data":null}}` observation
per step in an ordered JSON array. Expected object fields must match.
Arrays must have the same length and order. Add `--baseline reference.json`
to check the complete state including extra keys. The reference must pass
the scenario first. Checks cover observed steps only.

For live execution replace `--trace` with `--adapter trusted.mjs`.
The module exports `perform(action, input)` returning the observable state
and optionally `dispose()` for cleanup. Only load trusted local code.
Use `--record new.json` to save a new trace. Use synthetic data throughout.
Traces can contain full response values and diagnostics can include scalar values.

## Verify a recorded Trace using only Python

Use Python 3.10+ without installing the SDK or Node.js.

```sh
python python/fae_behavior.py --spec contracts/behavior/switch-user.json --trace examples/behavior/reference.json --json
```

Add `--baseline reference.json` for exact state comparison. The Python
reader checks files only. Live adapters, recording and repair belong to
the Node CLI. See the [v1 draft](../site/pages/spec.md) for the
interoperability requirements.

## Interpret failures

Exit 0 means the evaluated trace passed. Exit 1 indicates an action
(`FAE201`) or state (`FAE202`) difference. Exit 2 indicates an input,
adapter or execution problem. Use `--json` to read the diagnostics array.
Each trace difference includes a one-based step, action, zero-based JSON
path, expected and actual observations and a suggested change. File checks
also locate the nearest available key using one-based line and column.
Live snapshots have no source file coordinates.

The same format helps diagnose schema and User payload changes.
Run `node examples/check-user.mjs examples/user-renamed.json` to see the
source of a missing field. Append `--json` for automation.

```text
error[INVALID_USER_RAW]: UserEntityRaw.email_address must be a string
  --> examples/user-renamed.json:1:36
   |
   | $.email_address
   |   ^^^^^^^^^^^^^
   = source: $.email
   = expected: string
   = actual: missing
   = help: If email is the intended address, map email to email_address in the provider.
```

## Propose and replay a repair

```sh
node packages/verify/cli.mjs --spec contracts/behavior/switch-user.json --adapter examples/external/adapter.mjs --baseline examples/behavior/reference.json --repair dist/rename.json --json
```

Only field moves declared in the scenario's `aliases` are eligible.
The runner tries them in order, retaining moves that reduce differences.
It refuses collisions and writes a new JSON mapping only if the projected
trace passes all requested checks. Existing files are never overwritten.
A successful projection still needs independent verification.

Use `--mapping dist/rename.json` to preview that projection on another trace.
For acceptance, apply the change in the application and run again without
`--mapping` or `--repair`. In this example, set the environment variable
`EXAMPLE_MAPPING` to the absolute mapping path for that run. See the
[MCP workflow](agents/contract-tools.md) for in-memory proposals.
