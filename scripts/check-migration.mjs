import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = await mkdtemp(join(tmpdir(), 'fae-migration-'));
const actions = 'examples/behavior/switch-user.actions.json';
const external = 'examples/external/adapter.mjs';
const draft = join(dir, 'draft.json');
function run(exit, ...args) {
  const p = spawnSync(process.execPath, ['packages/verify/fae.mjs', 'baseline', ...args],
    { encoding: 'utf8', timeout: 30000 });
  assert.equal(p.status, exit, p.stderr || p.stdout);
  assert.doesNotMatch(p.stdout + p.stderr, /hidden-value|@example.com/);
  return JSON.parse(p.stdout || p.stderr);
}

try {
  run(0, 'capture', actions, external, draft);
  const text = await readFile(draft, 'utf8');
  assert.doesNotMatch(text, /email|@example.com/);
  const record = JSON.parse(text);
  assert.equal(record.status, 'draft');
  assert.deepEqual(record.spec.steps[3].expect, { status: 'success', data: { id: 'B' } });
  run(2, 'capture', actions, external, draft);
  assert.equal(await readFile(draft, 'utf8'), text);
  const probe = join(dir, 'probe.mjs');
  const probeActions = join(dir, 'probe.json');
  const output = join(dir, 'probe-draft.json');
  const plan = { scenario: 'order', revision: 'old', fixture: 'tea',
    steps: [{ action: 'order', observe: ['totalCents'] }] };
  await writeFile(probeActions, JSON.stringify(plan));
  async function provider(value) {
    await writeFile(probe, `export function perform() {
      console.log('hidden-value');
      return { totalCents: ${value}, secret: 'hidden-value' };
    }`);
  }
  await provider('process.pid');
  assert.match(run(2, 'capture', probeActions, probe, output).diagnostics[0].message, /Unstable/);
  await assert.rejects(readFile(output), { code: 'ENOENT' });
  await provider(1500);
  run(0, 'capture', probeActions, probe, output);
  const order = await readFile(output, 'utf8');
  assert.doesNotMatch(order, /hidden-value/);
  console.log('PASS isolated capture, stability, selective fields and draft protection');
} finally {
  await rm(dir, { recursive: true, force: true });
}
