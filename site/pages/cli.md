# CLI commands

Use the local commands after building. In an installed verifier package, replace the two Node entry points with fae-verify and fae respectively.

```text
node packages/verify/cli.mjs --spec spec.json (--trace trace.json | --adapter trusted.mjs)
  [--baseline reference.json] [--record new.json] [--json]
  [--repair proposed.json | --mapping approved.json]

node packages/verify/fae.mjs baseline capture actions.json adapter.mjs draft.json
node packages/verify/fae.mjs baseline compare reviewed.json old.mjs new.mjs
node packages/verify/fae.mjs baseline minimize reviewed.json old.mjs new.mjs reduced.json [budget]
node packages/verify/fae.mjs discover targets.json suggested.json [manual.json]
node packages/verify/fae.mjs migrate plan before.json after.json [consumers.json]
node packages/verify/fae.mjs verify change evidence.json
node packages/verify/fae.mjs verify suite cases.json [--cache-dir directory]
node packages/verify/fae.mjs generate schema.json Model new-directory
```

## Large traces and incremental checks

```bash
node packages/verify/cli.mjs --spec contracts/behavior/switch-user.json --trace examples/behavior/stale.json --stream --batch-size 64 --limit 20 --offset 0 --json
node packages/verify/fae.mjs verify suite examples/behavior/suite.json --cache-dir dist/verified
```

The first example deliberately exits 1. `--stream` reads the original JSON array and optional `--baseline` in batches of 64 observations by default. Either `--batch-size` or `--limit` enables streaming. Use recorded files only, without adapters, recording, mapping or repair. The scenario remains in memory and a single large observation must still fit.

`--limit` caps retained diagnostics. A zero-based `--offset` requires a limit. Advance by the limit while `page.hasMore` is true. Every page rechecks the entire trace. Even an empty page keeps the overall exit code. Omitting the limit retains all diagnostics.

The second example reads an array of cases with unique `id`, `spec`, `trace` and optional `baseline`. Paths resolve relative to the manifest. Each case reports up to 20 diagnostics. Repeat runs read files to compute SHA-256 and report `reused: true` only for successful cases with identical content and reader fingerprints. Re-record traces after changing the application. Use a trusted local cache directory. Omit `--cache-dir` to run every case again.

## Other commands

Use one input source. An adapter exports perform(action, input) and optional dispose(). The record option writes a new trace. Repair proposes declared aliases only when replay passes. Mapping applies previously approved rules. Use --json for automated checks.

Verify change expects baseline, candidate, consumers and observations containing spec/trace pairs. Generate writes TypeScript, Python, Java, C# and OpenAPI models into a new directory. It supports object roots and nullable pairs. Validate constraints separately.

Exit 0 means success for that command. Capturing a draft does not approve it. Exit 1 indicates a breaking change or failed check. Exit 2 requires review. [Run a migration](./migration.md).
