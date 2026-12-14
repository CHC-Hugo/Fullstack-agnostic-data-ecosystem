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
  const reviewed = join(dir, 'reviewed.json');
  const approved = async data => writeFile(reviewed, JSON.stringify({ ...data, status: 'reviewed' }));
  const pair = (exit, a, b) => run(exit, 'compare', reviewed, a, b);
  assert.match(run(2, 'compare', draft, external, external).diagnostics[0].message, /reviewed/);
  await approved(record);
  assert.equal(pair(0, external, 'examples/behavior/fae.mjs').status, 'passed');
  const stale = join(dir, 'stale.mjs');
  await writeFile(stale, `let selected;
  export function perform(action, id) {
    if (action === 'settle') return {status:'success', data:{id:selected}};
    if (action === 'clear') return {status:'idle', data:null};
    selected = id;
    return {status:'loading', data:id === 'B' ? {id:'A', secret:'hidden-value'} : null};
  }`);
  const failure = pair(1, external, stale);
  assert.ok(failure.differences.diagnostics.some(d => d.path === '$[2].state.data'));
  await approved(JSON.parse(order));
  const old = join(dir, 'old.mjs');
  await writeFile(old, await readFile(probe));
  await provider(15);
  const changed = pair(1, old, probe);
  assert.equal(changed.differences.diagnostics[0].path, '$[0].state.totalCents');
  assert.equal(changed.candidate.diagnostics[0].actual, '15');
  const both = pair(1, probe, probe);
  assert.ok(both.differences.passed && !both.reference.passed && !both.candidate.passed);
  await provider(1500);
  assert.equal(pair(0, old, probe).status, 'passed');
  await writeFile(probe, 'export function perform() { return {}; }');
  assert.equal(pair(2, old, probe).status, 'review');
  await writeFile(probe, 'throw new Error("hidden-value");');
  assert.equal(pair(2, old, probe).status, 'review');
  console.log('PASS paired comparison, stale data, identical regressions, missing observations and crashes');
  const reduced = join(dir, 'minimal.json');
  const padded = JSON.parse(order);
  padded.spec.steps = ['pad', 'start', 'pad', 'order', 'pad'].map(action =>
    ({ action, expect: { totalCents: 1500 } }));
  await approved(padded);
  const original = await readFile(reviewed, 'utf8');
  await writeFile(probe, `let ready = false;
    export function perform(action) {
      if (action === 'start') ready = true;
      return { totalCents: ready && action === 'order' ? 15 : 1500 };
    }`);
  const minimize = (exit, ...extra) => run(exit, 'minimize', reviewed, old, probe, reduced, ...extra);
  assert.equal(minimize(2, '2').reason, 'budget');
  await assert.rejects(readFile(reduced), { code: 'ENOENT' });
  const report = minimize(0);
  assert.equal(report.status, 'minimized');
  assert.deepEqual(report.keptSteps, [2, 4]);
  assert.equal(run(1, ...report.replay.slice(2)).candidate.diagnostics[0].path, '$[1].state.totalCents');
  const minimal = JSON.parse(await readFile(reduced, 'utf8'));
  for (const step of minimal.spec.steps) {
    const single = join(dir, 'single.json');
    await writeFile(single, JSON.stringify({ ...minimal, spec: { ...minimal.spec, steps: [step] } }));
    run(0, 'compare', single, old, probe);
  }
  assert.equal(await readFile(reviewed, 'utf8'), original);
  await provider('process.pid');
  assert.equal(minimize(2).reason, 'unstable');
  assert.deepEqual(JSON.parse(await readFile(reduced, 'utf8')), minimal);
  console.log('PASS minimal reproducer, original step identity, budget and unstable results');
} finally {
  await rm(dir, { recursive: true, force: true });
}
