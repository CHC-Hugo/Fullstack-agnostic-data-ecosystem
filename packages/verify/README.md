# @faehq/verify

**Check that a rewrite or migration preserves API contracts and application behavior.**

Coding agents have made rewriting a frontend, backend or data layer cheap. Showing that the new version still behaves like the old one has not become cheaper. FAE (Framework-Agnostic Equivalence) compares the response shape and the sequence of states a user sees, and reports each difference with the failing step, field path and repair hint. The application under test does not need to adopt FAE.

Requires Node.js 22.13 or newer.

## Check a recorded trace

Describe the scenario. Each step names an action and the state you expect after it.
Expected objects are subsets: fields you leave out are not checked.

```json
{
  "version": 1,
  "scenario": "switch-user",
  "steps": [
    { "action": "select", "input": "A", "expect": { "status": "loading", "data": null } },
    { "action": "settle", "expect": { "status": "success", "data": { "id": "A" } } },
    { "action": "select", "input": "B", "expect": { "status": "loading", "data": null } }
  ]
}
```

Record what your application did, one `{ action, state }` per step, from a test,
a log or a browser session. Save the two files and run:

```sh
npx -p @faehq/verify fae-verify --spec scenario.json --trace trace.json
```

If the trace still shows A's data while B loads, the check exits 1:

```text
error[FAE202]: Behavior differs from switch-user
  --> trace.json:4:50
   = step 3: select
   |
   | $[2].state.data
   |            ^^^^
   = expected: null
   = actual: object
   = help: Clear the previous result before exposing a new selection.
```

Append `--json` for a report a coding agent or CI step can read. Add
`--baseline reference.json` to compare every recorded field against a passing
trace, not just the fields the scenario names.

## Exit codes

| Exit | Meaning |
| --- | --- |
| 0 | Passed. |
| 1 | Drift: behavior or a contract changed. |
| 2 | Needs review: invalid input, an incomplete trace or an unsupported schema. |

## Commands

| Command | Purpose |
| --- | --- |
| `fae-verify --spec s.json --trace t.json` | Check a recorded trace. |
| `fae-verify --spec s.json --adapter app.mjs` | Run a trusted adapter and check it live. |
| `fae baseline capture actions.json app.mjs draft.json` | Record a draft baseline from an existing app. |
| `fae baseline compare reviewed.json old.mjs new.mjs` | Compare two implementations against a reviewed baseline. |
| `fae migrate plan before.json after.json [consumers.json]` | Compare two JSON Schemas and list affected consumers. |
| `fae generate schema.json Model out-dir` | Generate TypeScript, Python, C# and Java transport models. |

Commands never overwrite an existing output file.

## Library

```ts
import { verify } from '@faehq/verify';
import { compareSchemas } from '@faehq/verify/schema';

const result = verify(spec, trace);
if (!result.passed) console.log(result.diagnostics);

const { status, diagnostics } = compareSchemas(before, after); // 'compatible' | 'breaking'
```

Diagnostics redact values of sensitive fields such as passwords, tokens and email addresses.

## Large recorded traces

Use `fae-verify --spec scenario.json --trace trace.json --stream --limit 20 --offset 0 --json`
to check every row while retaining one page of diagnostics. Add `--baseline reference.json`
for exact comparison. The scenario stays in memory.

Use `fae verify suite cases.json --cache-dir .fae-cache` with a trusted local cache.
Each array entry needs a unique `id`, a `spec` path, a `trace` path and optionally a
`baseline` path, relative to the manifest. Re-record after application changes.
Only successful cases with unchanged inputs and reader fingerprints are reused.

## Learn more

- [Documentation](https://chc-hugo.github.io/Fullstack-agnostic-data-ecosystem/)
- [Behavior verification guide](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/blob/main/docs/behavior-verification.md)
- [Diagnostic codes and repository](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem)

MIT License.
