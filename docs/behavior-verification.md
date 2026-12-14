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

Install the published package with `npm install -D @faehq/verify` in the test
project, or run it once with `npx -p @faehq/verify fae-verify`. Use
`npx fae-verify` there in place of `node packages/verify/cli.mjs`. Options
added after the latest npm release, such as `--stream`, need a workspace
build until the next release; see the [changelog](../CHANGELOG.md).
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

Each difference also carries a stable `reason` for automation:
`action-order`, `missing-field`, `extra-field`, `unexpected-data`,
`value-mismatch` or `signed-zero`. `suggestion.kind` names the kind of fix,
such as `clear-previous-result` or `restore-field`. Match on these fields
rather than on the message or help text.

Exit 2 also covers input that cannot be compared safely: duplicate object
keys (both positions are reported), numbers that overflow such as `1e400`,
and adapter states that are not plain JSON, such as arrays with missing
elements, cycles or class instances. Fix the recorder and record again.

For a large trace, add `--stream` to read it in batches and `--limit 20
--offset 0` to keep one page of diagnostics. Every row is still checked and
the verdict does not change. To check many recorded scenarios, list them in
a [suite file](../examples/behavior/suite.json) and run
`fae verify suite cases.json --cache-dir .fae-cache`. The cache reuses a
passing case only while its files and the verifier are unchanged. See the
[CLI reference](../site/pages/cli.md) for every option.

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
