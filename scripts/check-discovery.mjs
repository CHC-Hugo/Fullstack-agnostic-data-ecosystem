import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { plan } from '@faehq/verify/plan';

const dir = await mkdtemp(join(tmpdir(), 'fae-discover-'));
const output = join(dir, 'suggested.json');
const load = async path => JSON.parse(await readFile(path, 'utf8'));
const example = 'examples/discovery/targets.json';
function discover(exit, ...args) {
  const result = spawnSync(process.execPath, ['packages/verify/fae.mjs', 'discover', ...args],
    { encoding: 'utf8', timeout: 30000 });
  assert.equal(result.status, exit, result.stdout + result.stderr);
  return JSON.parse(result.stdout || result.stderr);
}
try {
  const report = discover(0, example, output);
  const expected = await load('examples/consumers.json');
  const actual = await load(output);
  assert.deepEqual(actual, expected);
  assert.deepEqual(report.reads.map(row => row.path), ['$.items[].cents', '$.shipped']);
  assert.ok(report.reads.every(row => row.line > 0 && row.column > 0 && row.file.endsWith('order.ts')));
  const before = await load('contracts/order.v1.json'), after = structuredClone(before);
  after.properties.items.items.properties.cents.type = 'string';
  assert.deepEqual(plan(before, after, actual).impact.map(x => x.name), ['Order summary']);
  const targets = join(dir, 'targets.json');
  const file = resolve('examples/discovery/order.ts');
  const manual = join(dir, 'manual.json');
  await writeFile(manual, JSON.stringify([{ name: 'Order summary', paths: ['$.id'], scenarios: ['legacy'] }]));
  const first = { file, name: 'Order summary', export: 'first', scenarios: ['order-total'] };
  await writeFile(targets, JSON.stringify([first]));
  const merged = join(dir, 'merged.json');
  discover(0, targets, merged, manual);
  const [entry] = await load(merged);
  assert.deepEqual(entry.paths.sort(), ['$.id', '$.items[].cents']);
  assert.deepEqual(entry.scenarios.sort(), ['legacy', 'order-total']);
  await writeFile(targets, JSON.stringify([first, { ...first, export: 'dynamic' }]));
  const unknown = join(dir, 'unknown.json');
  const review = discover(2, targets, unknown, manual);
  assert.equal(review.status, 'review');
  assert.equal(review.unresolved[0].reason, 'dynamic key');
  assert.equal(review.unresolved[0].line, 18);
  await assert.rejects(readFile(unknown), { code:'ENOENT' });
  const cases = join(dir, 'cases.ts');
  await writeFile(cases, `
    type Order = { items: { cents: number }[]; shipped: boolean };
    export const summary = (order: Order) => {
      const label = (order: { label: string }) => order.label;
      return order['items'].map(line => line['cents']);
    };
    export const untyped = ({ shipped }: any) => shipped;
    export const writeOnly = (order: Order) => { order.shipped = false; };
  `);
  await writeFile(targets, JSON.stringify([{ ...first, file: cases, export: 'summary' }]));
  assert.deepEqual(discover(0, targets, unknown).reads.map(r => r.path), ['$.items[].cents']);
  discover(2, targets, unknown);
  await writeFile(targets, JSON.stringify(['untyped', 'writeOnly'].map(key => ({ ...first, file: cases, export: key }))));
  const blocked = discover(2, targets, join(dir, 'blocked.json'));
  assert.deepEqual(blocked.unresolved.map(row => row.reason), ['untyped input', 'write access']);
  console.log('PASS labelled reads: 0 false positives, 0 misses. Dynamic keys, writes and untyped reads require review.');
} finally {
  await rm(dir, { recursive:true, force:true });
}
