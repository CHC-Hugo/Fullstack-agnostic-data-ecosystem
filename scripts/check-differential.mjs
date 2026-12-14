import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { diff, verify } from '@faehq/verify';
import { samples, seed } from './behavior-samples.mjs';

const cases = samples(seed, 1000);
// Raw JSON retains overflow for both decoders.
const edge = '{"spec":{"version":1,"scenario":"overflow","steps":[{"action":"a","expect":{"x":1}}]},"trace":[{"action":"a","state":{"x":1,"extra":[1e999]}}],"exact":false}';
const input = '[' + edge + ',' + JSON.stringify(cases).slice(1);
const python = spawnSync(process.env.PYTHON || 'python', ['-I', '-S', '-X', 'utf8', '-c', `
import sys, json
sys.path.insert(0, "python")
from fae_behavior import verify, Review
def verdict(case):
    try:
        kwargs = {"baseline": case["reference"]} if case["exact"] else {}
        report = verify(case["spec"], case["trace"], **kwargs)
        return [0 if report["passed"] else 1, [[d["code"], d["step"], d["path"], d["reason"], d["suggestion"]["kind"]] for d in report["diagnostics"]]]
    except Review as e:
        return [2, [[e.code]]]
print(json.dumps([verdict(case) for case in json.load(sys.stdin)]))
`], { input, encoding: 'utf8', timeout: 30000, maxBuffer: 8 * 1024 * 1024 });
assert.equal(python.status, 0, python.error?.message ?? python.stderr);
const expected = JSON.parse(python.stdout);
function verdict({ spec, trace, reference, exact }) {
  try {
    const result = exact ? diff(spec, reference, trace) : verify(spec, trace);
    return [result.passed ? 0 : 1, result.diagnostics.map(d => [d.code, d.step, d.path, d.reason, d.suggestion.kind])];
  } catch (error) {
    if (!['FAE001', 'FAE002'].includes(error.code)) throw error;
    return [2, [[error.code]]];
  }
}
assert.equal(expected.length, cases.length + 1);
for (const [i, sample] of JSON.parse(input).entries()) {
  const actual = verdict(sample);
  actual[1].sort();
  expected[i][1].sort();
  assert.deepEqual(actual, expected[i], sample.spec.scenario + ' ' + JSON.stringify(sample));
}
console.log('PASS', expected.length, 'JS/Python comparisons, seed', seed);
