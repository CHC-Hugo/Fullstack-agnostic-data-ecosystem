# AGENTS.md

Guidance for coding agents working in this repository.

## Agent skills

### Issue tracker

Issues and specs are GitHub Issues in this repo (via `gh`). See `docs/agents/issue-tracker.md`.

### Triage labels

Default triage vocabulary: `needs-triage`, `needs-info`, `ready-to-implement` (maps from skill role `ready-for-agent`), `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: root `CONTEXT.md` + `docs/adr/`. See `docs/agents/domain.md`.

## Workflow

Preferred engineering chain for non-trivial work:

```text
grill-with-docs → to-spec → to-tickets → tdd / implement
```

Read `CONTEXT.md` and relevant ADRs before changing architecture or public APIs.

## Testing

- Runner: **Vitest** via root `npm test` (`vitest run`).
- Put tests next to source as `packages/<pkg>/src/**/*.test.ts`.
- Test only at agreed seams. Verification is the product ([ADR 17](docs/adr/0017-migration-verification-first.md)), so its seams come first:
  1. `@faehq/verify` package exports (`.`, `diagnostics`, `spec`, `schema`, `plan`, `repair`): verdicts, diagnostic codes, paths and source locations.
  2. The `fae-verify` and `fae` CLIs: exit codes (0 pass, 1 drift, 2 review), JSON reports and refusal to overwrite files. These tests run the built package, so `npm run build` must come before `npm test`.
  3. Reference SDK: Entity Service and the UserRepository contract (see spec #1).
- Assert external behavior only — no private helpers, SQL/driver internals or unexported verify modules.
- Use synthetic data. Never assert on or print values a diagnostic is meant to redact.
