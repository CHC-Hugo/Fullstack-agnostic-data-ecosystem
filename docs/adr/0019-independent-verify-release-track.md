---
status: accepted
---

# Version @faehq/verify separately from the reference SDK

[ADR 17](0017-migration-verification-first.md) releases `@faehq/verify`
independently, but the release tooling required every workspace package,
PyPI `fae-contracts` and NuGet `FAE.Contracts` to share one version. Verify
0.1.0 is on npm and keeps gaining features, while the SDK packages are not
published. Raising all fifteen versions for each verify release would make
SDK versions and changelog entries meaningless.

There are now two release tracks, defined in `scripts/release-tracks.mjs`:

- **verify**: `@faehq/verify`. Tagged `verify-vX.Y.Z`.
- **sdk**: the other twelve npm packages, `fae-contracts` and `FAE.Contracts`.
  Their versions stay aligned. Tagged `vX.Y.Z`.

Each track follows the version policy in `CHANGELOG.md` and has its own
changelog section. The documentation site shows the verify version, because
verify is the product. Packing and draft releases check that a tag matches
its track.

The Python behavior reader `fae-behavior` currently ships inside
`fae-contracts`. Readers agree through the behavior specification version and
the conformance fixtures, not through package versions, so it stays on the sdk
track until it is published as its own package.
