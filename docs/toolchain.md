# Check a change before rollout

Run `npm ci` and `npm run build` with Node.js 22.13 or newer. The local
`fae` and `fae-verify` binaries both ship in `@faehq/verify`. The commands
below use the tracked entry points so they also work from a checkout.

## Reproduce a failure that passes schema validation

```sh
node scripts/check-impact.mjs
```

This example uses the [Order service](../packages/order/src/index.ts) to
load a synthetic order worth 1,500 cents. In a second run the provider
accidentally sends 15. Both responses have numeric amounts and satisfy
the same contract. The [reviewed observation](../contracts/behavior/order-total.json)
catches the difference at `$[0].state.totalCents`. The script asserts that
the good run passes, the changed unit fails and missing evidence needs review.

## Plan a contract change

```sh
npm run contract:export -- examples/order-breaking.mjs dist/breaking.json
node packages/verify/fae.mjs migrate plan contracts/order.v1.json dist/breaking.json examples/consumers.json
```

Expect exit 1. Changing cents to a string affects the Order summary and
selects the `order-total` replay. Edit the [consumer manifest](../examples/consumers.json)
to describe actual dependencies. A component can declare a parent path
such as `$.items` or a nested one such as `$.items[].cents`. This is explicit
coverage. It cannot discover undeclared consumers by scanning code.

The plan distinguishes additive changes, removals, presence changes and
constraints. It suggests a staged rollout and rollback. The relation
metadata indicates where references need integrity checks. It neither
inspects deployed data nor executes SQL. Backfill before enforcing a new
required field. Keep old fields while older readers remain in service.

Comparison supports bounded strings and arrays, numeric bounds, defaults,
formats, patterns, local acyclic `#/$defs/...` references and simple unions.
Changed alternatives are flagged conservatively, including reordering.
External references, recursion, unsupported keyword combinations and
excessive expansion require review. A compatibility check cannot prove
equivalence of regular expressions or domain rules.

## Generate transport models

```sh
node packages/verify/fae.mjs generate contracts/order.v1.json Order dist/order-models
```

Use a new output directory each time. This creates TypeScript interfaces,
Python Pydantic models, C# records, Java records and an OpenAPI 3.1 document
with reusable schemas and no invented routes. Use `model_dump(by_alias=True,
exclude_unset=True)` for Python wire keys. Python and C# property names have
prefixes to avoid reserved words. Supported input is an object with simple
identifier keys, nested records, arrays, scalars and nullable pairs.
Other unions and incompatible identifiers are rejected. Generated types
describe transport shapes. Validate against the original schema for constraints,
required presence, extra fields, defaults and numeric ranges. Java and C#
use signed 64-bit integers and doubles. Review precision for money and large IDs.

## Verify observations

`node packages/verify/fae.mjs verify change evidence.json` accepts a JSON object
containing `baseline` and `candidate` schema objects, a `consumers` array and
`observations` containing pairs of reviewed `spec` and observed `trace`.
Use [the runnable example](../scripts/check-impact.mjs) to construct this input.
The [MCP tools](agents/contract-tools.md) use the same evaluator.

| Exit | Meaning |
| --- | --- |
| 0 | Supplied checks passed under the declared coverage. |
| 1 | Breaking schema change or failed observed behavior. |
| 2 | Review required, missing observations, uncovered changes or invalid input. |

Keep reviewed specs in version control. A matching scenario name cannot prove
that a trace came from a particular application or commit. Collect traces in
a trusted test job and review the assertions independently.

## Integration and performance

- [Nested relations and transactional SQLite links](relations.md)
- [Node HTTP and SQLite](http.md) with CRUD, isolation, pagination, rollback and amount conversions
- [Python and ASP.NET Core](integrations.md) and [Spring Boot and Blazor](extra-stacks.md)
- MariaDB 11.4 uses the MySQL document adapter and schema. CI exercises that adapter against MariaDB.

Run `npm run check:performance` for nine measured rounds after warmup.
The absolute limits in [performance-budget.json](../scripts/performance-budget.json)
are deliberately broad CI smoke checks in microseconds per operation.
The 20-reader case also checks provider call counts. For a tighter local gate,
save `node scripts/benchmark.mjs --json > baseline.json` on the same machine
and run `node scripts/check-performance.mjs baseline.json`. A median above
150% of the reference fails, as does exceeding the absolute ceiling. Use
the same Node version and avoid concurrent workloads.

## Prepare a release candidate

```sh
npm run pack:workspaces
python -m pip install build
python -m build --outdir dist/release
dotnet restore dotnet/Fae.Contracts.csproj --locked-mode
dotnet pack dotnet/Fae.Contracts.csproj -c Release --no-restore -o dist/release
python scripts/check-licenses.py
```

Use the [version policy](../CHANGELOG.md). `@faehq/verify` and the reference
SDK are separate release tracks ([ADR 19](adr/0019-independent-verify-release-track.md)).
Run `node scripts/release-tracks.mjs` to print both versions. The manual
Release candidates workflow checks that the SDK track's versions are aligned,
that the changelog has a section for the verify version and that npm entry
points are packed. It builds the Python validator and NuGet package, and
uploads artifacts with checksums. On an existing `verify-vX.Y.Z` or `vX.Y.Z`
tag that matches its track, the optional draft input creates a GitHub
draft. No registry credentials are required for building. Before publishing,
confirm registry namespace ownership and dependency versions,
then review the exact artifacts. The workflow never publishes to registries.

CI and the release workflow check each archive for MIT metadata and the
full [license](../LICENSE). Keep each npm workspace's LICENSE identical to
the root file so direct workspace packing also includes the notice.
