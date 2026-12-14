# Changelog

FAE releases on two tracks ([ADR 19](docs/adr/0019-independent-verify-release-track.md)).
`@faehq/verify` has its own version. The reference SDK packages, PyPI
`fae-contracts` and NuGet `FAE.Contracts` share another.

## @faehq/verify 0.2.1 (unreleased)

- Point the homepage, repository and README links at the renamed repository
  `CHC-Hugo/framework-agnostic-equivalence` and its documentation site
  ([ADR 20](docs/adr/0020-rename-repository.md)). The links in 0.2.0 lead to
  the old documentation address, which no longer exists. No code changes.

## @faehq/verify 0.2.0 (2026-12-14)

### Added

- `fae-verify --stream` reads a recorded trace in batches (`--batch-size`,
  default 64) instead of loading the whole file. Verdicts, diagnostic codes
  and source locations match the in-memory reader. `--baseline` streams the
  reference trace in step with the candidate.
- `--limit` and `--offset` page the diagnostics. Every row is still checked
  and the verdict is unchanged. JSON reports add `page.total` and
  `page.hasMore`.
- `fae verify suite cases.json [--cache-dir directory]` checks many recorded
  scenarios. With a cache directory, a case that passed is reused only while
  its scenario, traces and the verifier version are unchanged. Use a trusted
  local directory.
- Each behavior diagnostic carries a stable `reason` (`action-order`,
  `missing-field`, `extra-field`, `unexpected-data`, `value-mismatch`,
  `signed-zero`) and a machine-readable `suggestion.kind`.

### Changed

These inputs used to be compared and now need review (`FAE001`, exit 2).
Fix the recorder or producer, then record the trace again.

- Duplicate keys in a JSON object. The report shows both positions.
- Numbers that overflow, such as `1e400`.
- Observations from adapters or library calls that are not plain JSON:
  missing array elements, cycles, non-finite numbers, class instances or a
  `__proto__` key.

`-0` is now kept when a trace is recorded and reported as `signed-zero`
instead of being printed as `0`.

Source trees and line indexes are built only when a diagnostic needs a
location, which lowers time and peak memory for passing traces.

## @faehq/verify 0.1.0 (2026-12-14)

First npm release. Try it with `npx -p @faehq/verify fae-verify`.

- Verify a recorded trace or a trusted adapter against a scenario, or
  against a passing baseline field by field. Diagnostics name the step,
  JSON path, file position and a repair hint, and redact sensitive values.
- Return review (exit 2) for incomplete or malformed observations. A missing
  expected field within an observed state still reports drift (exit 1).
- `fae baseline capture`, `compare` and `minimize`, `fae migrate plan`,
  `fae verify change`, `fae discover` and `fae generate`.
- Propose and replay field mappings with `--repair` and `--mapping`.

## Reference SDK 0.1.0 (unreleased)

Covers the other twelve `@faehq/*` packages, `fae-contracts` and `FAE.Contracts`.

- License FAE under MIT.
- Define application models, batch related reads and verify JSON contracts.
- Compare recorded behavior and run Node HTTP, Python and .NET integration examples.
- Generate transport models, plan contract migrations and check consumer evidence through MCP.
- Build local npm packages, a Python validator and a .NET validation package.
- Verify recorded traces with the standalone Python reader `fae-behavior` and
  the v1 conformance fixtures. It applies the same input checks, `reason`
  values and suggestions as `@faehq/verify` 0.2.0.

## Repository

- Replay a Black release migration and a JSON Server HTTP migration with
  seeded faults. Publish a 53-pair compatibility dataset and reader cost
  measurements on the documentation site.
- Run JS and Python differential checks, trace property checks and nine
  verifier mutations in CI.

## Version policy

Before 1.0, increment the minor version for incompatible public changes and
the patch version for compatible fixes. From 1.0, use major versions for
breaking changes and minor versions for backward-compatible features.
Version each release track on its own and keep versions aligned within the
reference SDK track. Tag verify releases `verify-vX.Y.Z` and SDK releases
`vX.Y.Z`. Record affected fields, coexistence steps and rollback
instructions here before shipping an incompatible change. Contract
snapshots have their own version and require separate review.
