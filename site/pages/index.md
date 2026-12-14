# Check a rewrite with FAE

A user selects B while A's profile is visible. The server returns the right JSON for B, but A's personal details stay on screen during loading. **Which check catches it?** Compare the sequence of visible states.

## What FAE checks

Use FAE when you, or a coding agent, rewrite part of a system and need to know that nothing users rely on has changed.

| Question | Command | What you get |
| --- | --- | --- |
| Does the new version show the same states in the same order? | `fae-verify` | The step, field path and a fix hint |
| Do the old and new applications behave the same for the same actions? | `fae baseline capture`, `compare` | Differences from the reviewed baseline and between the two runs |
| Will this API schema change break a consumer? | `fae migrate plan` | Breaking fields, affected consumers and the scenarios to replay |
| Which code reads this field? | `fae discover` | Source locations, as suggestions to review |
| Which steps actually cause the failure? | `fae baseline minimize` | The shortest replay that still fails |
| Can a renamed field be mapped back? | `fae-verify --repair` | A field mapping, proposed only after it makes the trace pass |
| How do I check a large trace or many scenarios? | `--stream`, `fae verify suite` | Batched reading, paged reports and reuse of unchanged passing cases |

Every check ends with an exit code: 0 passed, 1 behavior or a contract changed, 2 a person needs to review. See the [CLI reference](./cli.md) for every option.

A typical migration check:

1. Record actions and visible states from the old application as a draft baseline.
2. A person reviews the draft and marks it reviewed.
3. Replay the same actions against the new application.
4. Compare: pass, or the step and field that differ.

FAE is not an application framework and does not replace unit tests. It checks only what a scenario names or a baseline records. The application under test does not install FAE: any stack that can write JSON works. Install the checker with `npm install -D @faehq/verify`. The TypeScript SDK pages describe the reference SDK, which serves as an example and a test subject.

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
