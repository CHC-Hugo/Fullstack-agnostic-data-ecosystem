import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const limits = JSON.parse(readFileSync(new URL('./performance-budget.json', import.meta.url)));
const sample = JSON.parse(execFileSync(process.execPath, ['scripts/benchmark.mjs', '--json']));
assert.deepEqual(sample.requestsFor20Readers, { default: 20, shared: 1 });
const baseline = process.argv[2] && JSON.parse(readFileSync(process.argv[2]));
if (baseline) {
  for (const key of ['node', 'platform', 'unit', 'rounds']) assert.equal(sample[key], baseline[key], key);
}
for (const [name, ceiling] of Object.entries(limits)) {
  const result = sample.results.find(row => row.name === name);
  const reference = baseline?.results.find(row => row.name === name);
  if (baseline) assert.equal(reference?.iterations, result.iterations, name);
  const max = reference ? Math.min(ceiling, reference.median * 1.5) : ceiling;
  if (!(result.median > 0 && result.median <= max)) {
    console.error('FAE301', name, result.median, 'us/op exceeds budget', max);
    process.exitCode = 1;
  }
}
console.log(JSON.stringify(sample));
