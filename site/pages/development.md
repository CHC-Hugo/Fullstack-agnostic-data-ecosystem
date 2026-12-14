# Performance and contributions

## Validate a change

Build first. For changes to a service or repository add a colocated Vitest case for observable behavior. A new framework adapter should clear old values, report errors and release its subscription. Include a failing fixture alongside the passing one.

```bash
npm run typecheck
npm test
npm run verify:behavior
npm run verify:migration
npm run contract:check
```

## Check both readers

Run after building. Set `FAE_SEED` to the unsigned 32-bit seed from a failure report to replay the same cases. The default is `20261214`.

```bash
npm run verify:conformance
npm run verify:differential
npm run verify:properties
npm run verify:mutations
```

These commands check fixed CLI fixtures and raw JSON, compare JS and Python verdicts and drift diagnostics on 1,000 generated scenarios plus an overflow case, check properties on 500 scenarios, then repeat those properties on nine individually modified copies of the JS reader. The score covers only these changes. A missing mutation site or crashed runner fails the job.

The full [migration study](./results) starts a fresh Black run and checks the revision, run ID and SHA-256 digest. The workflow must reject a deliberately broken control. All 11 selected upstream tests must pass on each clean build.

## Measure costs

```bash
npm run check:size
node scripts/benchmark.mjs --json > baseline.json
node scripts/check-performance.mjs baseline.json
```

Measure on the same machine and Node version. Compare medians over nine rounds after warmup. The lower of the absolute ceiling and 150% of the baseline applies. Check 20 concurrent readers produce one shared call. The 4 KiB gzip limit covers each tested core entry, excluding application code.

Review the [roadmap](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/blob/main/docs/verification-roadmap.md) and file a reproducible example with synthetic inputs, expected behavior and actual results.
