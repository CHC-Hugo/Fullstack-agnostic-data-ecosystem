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
node packages/verify/fae.mjs generate schema.json Model new-directory
```

Use one input source. An adapter exports perform(action, input) and optional dispose(). The record option writes a new trace. Repair proposes declared aliases only when replay passes. Mapping applies previously approved rules. Use --json for automated checks.

Verify change expects baseline, candidate, consumers and observations containing spec/trace pairs. Generate writes TypeScript, Python, Java, C# and OpenAPI models into a new directory. It supports object roots and nullable pairs. Validate constraints separately.

Exit 0 means success for that command. Capturing a draft does not approve it. Exit 1 indicates a breaking change or failed check. Exit 2 requires review. [Run a migration](./migration.md).
