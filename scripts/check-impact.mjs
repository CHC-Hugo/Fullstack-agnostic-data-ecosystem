import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { createOrderEntityService } from '@faehq/order';
import { capture } from '@faehq/verify';
import { verifyChange } from '@faehq/verify/plan';

const load = async path => JSON.parse(await readFile(path, 'utf8'));
const baseline = await load('contracts/order.v1.json');
const candidate = structuredClone(baseline);
candidate.properties.items.items.properties.cents.minimum = 0;
const consumers = await load('examples/consumers.json');
const spec = await load('contracts/behavior/order-total.json');
const request = { baseline, candidate, consumers };
const dir = await mkdtemp(join(tmpdir(), 'fae-impact-'));
try {
  async function check(data, exit, status) {
    const file = join(dir, 'evidence.json');
    await writeFile(file, JSON.stringify(data));
    const result = spawnSync(process.execPath, ['packages/verify/fae.mjs', 'verify', 'change', file], { encoding: 'utf8' });
    assert.equal(result.status, exit, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.status, status);
    return report;
  }
  const plan = verifyChange(request);
  assert.deepEqual(plan.replay, ['order-total']);
  assert.equal(plan.status, 'breaking');
  request.candidate = baseline;
  await check(request, 2, 'review');
  for (const cents of [1500, 15]) {
    const orders = createOrderEntityService({ fetchRaw: async id => ({ id, items: [{ sku: 'A', cents }] }) });
    const trace = await capture(spec, { perform: (_, id) => orders.fetch(id) });
    const report = await check({ ...request, observations: [{ spec, trace }] },
      cents === 1500 ? 0 : 1, cents === 1500 ? 'passed' : 'failed');
    if (cents === 15) assert.equal(report.checks[0].diagnostics[0].path, '$[0].state.totalCents');
  }
  console.log('PASS unchanged schema, detected cents/dollars drift and missing evidence');
} finally {
  await rm(dir, { recursive: true });
}
