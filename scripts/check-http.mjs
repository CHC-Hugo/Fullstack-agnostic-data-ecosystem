import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { capture, verify } from '@faehq/verify';
import { startApi } from '../examples/node-api/app.mjs';
import { connect } from '../examples/node-api/client.mjs';

for (const scenario of ['user-crud', 'user-pages', 'user-isolation', 'transfer-rollback', 'amount-time']) {
  const spec = JSON.parse(await readFile(`contracts/behavior/${scenario}.json`, 'utf8'));
  const api = await startApi();
  try {
    const trace = await capture(spec, connect(api.origin));
    const result = verify(spec, trace);
    assert.deepEqual(result.diagnostics, []);
    // Changing a single observed status must fail on the same step.
    const drift = structuredClone(trace);
    drift.at(-1).state.status = 'unexpected';
    const report = verify(spec, drift);
    assert.equal(report.passed, false);
    assert.equal(report.diagnostics[0].step, trace.length);
    assert.equal(report.diagnostics[0].path, `$[${trace.length - 1}].state.status`);
    console.log('PASS', scenario, trace.length, 'live steps and drift detection');
  } finally {
    await api.close();
  }
}
