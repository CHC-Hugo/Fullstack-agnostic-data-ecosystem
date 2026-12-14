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

## CLI benchmark for large traces

After building, run `node scripts/benchmark-stream.mjs`. Each case compares 10,000 synthetic observations to an exact baseline. These are medians of elapsed time and peak process RSS across five fresh processes, including startup, loading the scenario and both traces and emitting JSON. [Download samples](/stream.json).

| Mode | ms | Peak RSS (MiB) |
| --- | ---: | ---: |
| match-standard | 476.49 | 286.54 |
| match-stream | 344.29 | 89.98 |
| drift-standard | 498.73 | 306.52 |
| drift-stream | 460.17 | 110.25 |
| drift-paged | 368.88 | 89.95 |
| cached-match | 223.55 | 57.91 |

Every row matches in `match` and differs in `drift`. The `stream` cases return all diagnostics. The `paged` case returns only the first 20. The `cached-match` case reads all files for one previously successful suite entry. These timings on one Windows host cover more work than the [reader benchmark](./results).

## Measure costs

```bash
npm run check:size
node scripts/benchmark.mjs --json > baseline.json
node scripts/check-performance.mjs baseline.json
```

Measure on the same machine and Node version. Compare medians over nine rounds after warmup. The lower of the absolute ceiling and 150% of the baseline applies. Check 20 concurrent readers produce one shared call. The 4 KiB gzip limit covers each tested core entry, excluding application code.

Review the [roadmap](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/blob/main/docs/verification-roadmap.md) and file a reproducible example with synthetic inputs, expected behavior and actual results.
