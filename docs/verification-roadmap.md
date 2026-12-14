# Verifying a migration with FAE

Work in dependency order. The first deliverable is a reproducible
comparison of two applications using the same actions. A team should be able
to try it without adopting the FAE SDK or describing every field dependency.

## Starting point

Today a reviewer supplies a [scenario](../contracts/behavior/switch-user.json)
with expectations. The [CLI](behavior-verification.md) can record a trace
and compare a candidate with a saved baseline. The [change planner](toolchain.md)
uses [declared consumers](../examples/consumers.json). These checks exercise
the current implementation after `npm ci` and `npm run build`.

```sh
npm run verify:behavior
node scripts/check-impact.mjs
```

Keep raw input contracts separate from observed state, following
[ADR 16](adr/0016-raw-entity-contracts.md). Compare observable transitions
across frameworks as described in [ADR 8](adr/0008-frontend-parity-is-semantic.md).

## Wave 1 — Compare two implementations

- [x] **1. Capture a draft baseline from an existing test.** Start with the
  [external client](../examples/external/app.mjs). A test adapter supplies
  actions and an allowlist of observable fields. Record the results without
  requiring the author to write expectations first. Save a new draft with
  revision, fixture and adapter identity. Require explicit review before reuse.
  Check that two clean runs produce the same observations, that an injected
  secret never reaches disk or logs, and that unstable values trigger review.
  Never replace a reviewed baseline.

- [x] **2. Run a paired comparison.** After 1, drive two isolated application
  processes with identical actions and fresh synthetic fixtures. Report
  differences between runs separately from violations of reviewed expectations.
  Include step, field path, expected and actual values, and a replay command.
  Exercise equal runs, stale user data, and 1,500 vs 15 cents. Two identically
  wrong runs must still fail the reviewed amount check. Missing observations
  or a crashed adapter must block a pass.

Run `npm run verify:migration` after the build for the [paired comparison](behavior-verification.md#capture-and-compare).
The first implementation supports explicitly selected scalar leaves.

**Exit criterion.** From a clean checkout, reproduce a failure, fix only the
candidate and rerun successfully without touching the baseline. Record the
setup time and number of manual steps. Use this demo to recruit a pilot.

## Wave 2 — Explain failures and validate portability

The following three tasks can proceed independently after wave 1. Keep the
full scenario suite running while measuring the accuracy of impact analysis.

- [x] **3. Minimize a failing replay.** Remove groups of actions, reset both
  fixtures and rerun. Preserve the failing action identity, diagnostic code
  and field path even when step indexes shift. Produce a standalone example
  and command. On a deterministic padded fixture, deleting any remaining
  single step must lose the original failure. Label budget exhaustion or
  flaky results explicitly and retain the original trace.

- [x] **4. Discover field dependencies.** Use the TypeScript compiler to
  trace typed property access, aliases and destructuring to source locations.
  Export suggestions in the current consumer manifest format for review.
  Compare with a hand-labelled fixture set and report false positives,
  misses and unresolved dynamic keys. Verify that changing cents selects
  Order summary and leaves Shipment badge unaffected. Unknown reads must
  trigger review or a full run. Preserve manually declared dependencies.

Run `npm run verify:migration` and `npm run verify:discovery` after building.
The [migration guide](../site/pages/migration.md) includes both CLI examples.
Reduction requires replayable fixtures. Discovery covers selected typed
functions and produces suggestions for review. Keep running the full suite.

- [x] **5. Publish a portable behavior specification draft.** Start from
  the existing [v1 schema](../packages/verify/behavior.schema.json). Document
  step ordering, absent vs null fields, object and array comparisons, error
  paths, version negotiation and handling of unsupported features. Ship
  valid and invalid fixtures with expected verdicts. Require an independent
  Python implementation with no Node subprocess and the JS runner to agree
  on every fixture before declaring the format stable.

The [v1 draft](../site/pages/spec.md) covers recorded traces. Run
`npm run verify:conformance` after building to compare both CLIs against
the [shared fixtures](../contracts/conformance/behavior-v1.json).
The [Python reader](../python/fae_behavior.py) can also run on its own.

## Wave 3 — Validate on independent projects

- [x] **6. Reproduce a real open-source migration.** Shortlist projects
  during wave 1. Select a maintained multi-module application with a documented
  migration, two buildable revisions, a reusable test dataset and suitable
  redistribution terms. After 2, pilot one workflow without the SDK. Use
  3–5 to publish a reproducible case covering two more workflows, pinned
  revisions, setup commands, approved differences, a deliberately introduced
  regression and its minimized replay. Report integration effort, false alarms
  and missed seeded defects separately from genuine upstream findings.

- [x] **7. Build a compatibility dataset.** Start collecting after 2, then
  use 5 to validate records and 6 to add independent cases. Begin with
  user switching, missing data, renamed fields, subscription ordering and
  order totals. Record scenario version, stack versions, revision, fixture
  seed, expected and actual verdict, duration and reproduction instructions.
  Store only synthetic or cleared data. Run a small matrix on pull requests
  and the wider matrix on a schedule. Publish an initial target of 30
  distinct applicable scenario/stack pairs with reproducible results.
  Track skipped, unsupported and unstable pairs separately from passes.
  Repeated runs of one pair do not increase coverage.

**Release decision.** Compare the pilot against the project's existing tests
using the same revisions and injected defects. Publish setup time, runtime,
detected regressions and false alarms for both. If FAE adds no coverage or
saves no investigation time, document the gap before expanding the matrix.

The [Black pilot](../site/pages/results.md) caught a seeded quote regression
outside the selected upstream tests, with longer runtime. Keep upstream tests
and add focused consumer checks. The [initial dataset](../benchmarks/results/compatibility.json)
covers 53 distinct pairs. Next, measure investigation time in a second project
before drawing broader conclusions.
