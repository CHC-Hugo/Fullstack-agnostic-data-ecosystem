# Check a rewrite with FAE

A user selects B while A's profile is visible. The server returns the right JSON for B, but A's personal details stay on screen during loading. **Which check catches it?** Compare the sequence of visible states.

## Reproduce the failure

Use a [checkout](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem) with Node.js 22.13+ and npm. Run all commands from the repository root. The application under test can use any SDK.

```sh
npm ci
npm run build
node packages/verify/cli.mjs --spec contracts/behavior/switch-user.json --trace examples/behavior/reference.json
node packages/verify/cli.mjs --spec contracts/behavior/switch-user.json --trace examples/behavior/stale.json
```

The first trace passes. The last command deliberately exits 1. At step 3, `$[2].state.data` should be null. Clear the previous profile as soon as selection changes, then capture the result again. An HTTP success alone cannot demonstrate this transition.

## Choose a path

- [Compare an existing application with its replacement](./migration.md). Capture a draft, review it and replay it.
- [Build a typed model](./entities.md). Add friends without changing the original User definition.
- [Find a diagnostic](./errors.md) or look up a [CLI option](./cli.md).
- Give a coding agent the [machine-readable reference](./agents.md).

These guides follow the repository checkout. The version in the navigation comes from the workspace manifest and may be unreleased.
