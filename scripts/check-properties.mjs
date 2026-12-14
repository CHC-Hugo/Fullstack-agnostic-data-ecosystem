import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import * as reader from '@faehq/verify';
import { samples, seed } from './behavior-samples.mjs';

export function properties({ verify, diff }, count = 500) {
  const nullable = { version: 1, scenario: 'null', steps: [{ action: 'read', expect: { x: null } }] };
  assert.equal(verify(nullable, [{ action: 'read', state: {} }]).passed, false);
  for (const { spec, reference } of samples(seed, count)) {
    const label = spec.scenario;
    const key = Object.keys(reference[0].state)[0];
    const candidate = structuredClone(reference);
    const original = structuredClone(candidate);
    assert.ok(verify(spec, candidate).passed, label);
    assert.ok(diff(spec, reference, candidate).passed, label);
    assert.deepEqual(candidate, original, label);

    // Additional fields are safe for partial matching but change an exact baseline.
    candidate[0].state.extra = [true, false];
    assert.ok(verify(spec, candidate).passed, label);
    const strict = diff(spec, reference, candidate);
    assert.equal(strict.passed, false, label);
    assert.equal(strict.diagnostics[0].path, '$[0].state.extra', label);

    // Changing order matters even when the same items are present.
    const ordered = structuredClone(candidate);
    ordered[0].state.extra.reverse();
    assert.equal(diff(spec, candidate, ordered).passed, false, label);
    ordered[0].state.extra.pop();
    assert.equal(diff(spec, candidate, ordered).passed, false, label);
    delete ordered[0].state.extra[0];
    assert.throws(() => verify(spec, ordered), { code: 'FAE001' }, label);

    delete candidate[0].state[key];
    assert.equal(verify(spec, candidate).passed, false, label);
    assert.throws(() => diff(spec, candidate, reference), /Baseline fails/, label);
    assert.throws(() => verify(spec, reference.slice(1)), { code: 'FAE001' }, label);
    const swapped = structuredClone(reference);
    swapped[0].action = 'different';
    assert.equal(verify(spec, swapped).diagnostics[0]?.code, 'FAE201', label);
    const extra = verify(spec, [...reference, reference[0]]);
    assert.equal(extra.passed, false, label);
    assert.equal(extra.diagnostics[0].step, reference.length + 1, label);
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  properties(reader);
  console.log('PASS 500 generated scenarios, seed', seed);
}
