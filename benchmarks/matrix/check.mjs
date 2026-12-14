import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = file => JSON.parse(readFileSync(new URL('../' + file + '.json', import.meta.url)));
const matrix = read('results/compatibility');
const study = read('results/black');
const pins = read('black/versions');
const minimal = read('results/minimal');
assert.deepEqual(minimal.spec.steps, read('black/reviewed').spec.steps.filter(s => s.action === 'quotes'));
assert.equal(matrix.distinct, 53);
assert.equal(matrix.unexpected, 0);
assert.equal(matrix.rows.length, matrix.distinct);
assert.equal(new Set(matrix.rows.map(r => r.stack + '/' + r.scenario)).size, matrix.distinct);
assert.deepEqual(matrix.totals, {pass:52, drift:1, review:0, skipped:0, unsupported:0, unstable:0});
for (const [key, count] of Object.entries(matrix.totals)) {
  assert.equal(matrix.rows.filter(r => r.actual === key).length, count);
}
assert.deepEqual(matrix.rows.filter(r => r.versions.black), study.rows.filter(r => r.variant === 'clean'));
for (const stack of ['fastapi','django','flask','minimal','controllers']) {
  assert.equal(matrix.rows.filter(r => r.stack === stack && r.variant === 'clean').length, 9);
}
for (const r of [...matrix.rows, ...study.rows]) {
  assert.match(r.revision, /^[0-9a-f]{40}$/);
  assert.equal(r.revision, r.versions.black ? pins[r.versions.black][0] : matrix.revision);
  assert.ok(r.seed && r.command && r.version === 1 && Object.keys(r.versions).length >= 2);
  assert.ok(Number.isFinite(r.durationMs) && r.durationMs > 0);
  assert.equal(r.approved, r.stack === 'black-25.1.0' && r.scenario === 'black-unicode');
  assert.equal(r.expected, r.approved || r.scenario === 'black-' + r.variant ? 'drift' : 'pass');
  assert.equal(r.actual, r.expected);
}
assert.equal(study.rows.length, 24);
assert.equal(study.comparisons.length, 6);
for (const version of Object.keys(pins)) {
  for (const variant of ['clean', 'check', 'quotes']) {
    const run = study.comparisons.find(c => c.version === version && c.variant === variant);
    assert.equal(run.upstreamTests, 11);
    assert.equal(run.failed.length > 0, variant === 'check');
    assert.deepEqual(run.detected, variant === 'clean' ? [] : [variant]);
    const rows = study.rows.filter(r => r.versions.black === version && r.variant === variant);
    assert.equal(new Set(rows.map(r => r.scenario)).size, 4);
    assert.equal(Math.round(rows.reduce((s, r) => s + r.durationMs, 0) * 1000), Math.round(run.faeMs * 1000));
  }
}
console.log('Validated 53 published pairs and six Black comparisons');
