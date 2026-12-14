# Changelog

## 0.1.0 (unreleased)

- Verify recorded traces with standalone Python and the v1 conformance fixtures.
- Return review (exit 2) for incomplete or malformed observations. A missing
  expected field within an observed state still reports drift (exit 1).

- License FAE under MIT.
- Define application models, batch related reads and verify JSON contracts.
- Compare recorded behavior and run Node HTTP, Python and .NET integration examples.
- Generate transport models, plan contract migrations and check consumer evidence through MCP.
- Build local npm packages, a Python validator and a .NET validation package.

## Version policy

Before 1.0, increment the minor version for incompatible public changes and
the patch version for compatible fixes. From 1.0, use major versions for
breaking changes and minor versions for backward-compatible features.
Keep the package versions aligned. Record affected fields, coexistence
steps and rollback instructions here before shipping an incompatible change.
Contract snapshots have their own version and require separate review.
