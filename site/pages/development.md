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

## Measure costs

```bash
npm run check:size
node scripts/benchmark.mjs --json > baseline.json
node scripts/check-performance.mjs baseline.json
```

Measure on the same machine and Node version. Compare medians over nine rounds after warmup. The lower of the absolute ceiling and 150% of the baseline applies. Check 20 concurrent readers produce one shared call. The 4 KiB gzip limit covers each tested core entry, excluding application code.

Review the [roadmap](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/blob/main/docs/verification-roadmap.md) and file a reproducible example with synthetic inputs, expected behavior and actual results.
