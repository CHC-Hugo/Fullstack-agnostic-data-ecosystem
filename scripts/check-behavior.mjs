import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdtemp, readFile, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { behaviorSpec } from '@faehq/verify/spec';

const spec = 'contracts/behavior/switch-user.json';
const cli = 'packages/verify/cli.mjs';
const root = await mkdtemp(join(tmpdir(), 'fae-external-'));
const adapter = join(root, 'adapter.mjs');
const mapping = join(root, 'mapping.json');
const baseline = 'examples/behavior/reference.json';

function run(expectedExit, args, useMapping = false) {
  const env = { ...process.env };
  delete env.EXAMPLE_MAPPING;
  if (useMapping) env.EXAMPLE_MAPPING = mapping;
  const result = spawnSync(process.execPath, [cli, '--json', '--spec', spec, ...args],
    { encoding: 'utf8', env, timeout: 15000 });
  assert.equal(result.status, expectedExit, result.stderr || result.stdout);
  return JSON.parse(result.stdout);
}

try {
  const renamed = spawnSync(process.execPath, ['examples/check-user.mjs', '--json', 'examples/user-renamed.json'],
    { encoding: 'utf8' });
  assert.equal(renamed.status, 1, renamed.stderr);
  const field = JSON.parse(renamed.stdout).diagnostics[0];
  assert.equal(field.path, '$.email_address');
  assert.equal(field.anchor, '$.email');
  assert.match(field.help, /map email to email_address/);
  const order = JSON.parse(await readFile('contracts/order.v1.json'));
  order.properties.items.items.properties.cents.type = 'string';
  const changed = spawnSync(process.execPath, ['scripts/diff-schema.mjs', '--json', 'contracts/order.v1.json', '-'],
    { encoding: 'utf8', input: JSON.stringify(order, null, 2) });
  assert.equal(changed.status, 1, changed.stderr);
  const issue = JSON.parse(changed.stdout).diagnostics[0];
  assert.deepEqual([issue.code, issue.path, issue.expected, issue.actual],
    ['FAE101', '$.items[].cents', 'number', 'string']);
  assert.ok(issue.line > 0 && issue.column > 0 && issue.help);
  assert.deepEqual(behaviorSpec.toJSONSchema(), JSON.parse(await readFile('packages/verify/behavior.schema.json')));
  for (const name of ['app.mjs', 'adapter.mjs']) {
    await copyFile('examples/external/' + name, join(root, name));
  }
  run(0, ['--adapter', 'examples/behavior/fae.mjs']);
  const stale = run(1, ['--trace', 'examples/behavior/stale.json', '--repair', mapping]);
  assert.equal(stale.diagnostics[0].path, '$[2].state.data');
  assert.equal(stale.diagnostics[0].line, 4);
  await assert.rejects(readFile(mapping), { code: 'ENOENT' });
  const external = ['--adapter', adapter, '--baseline', baseline];
  assert.deepEqual(run(1, external).diagnostics.map(d => d.path), [
    '$[1].state.data.email', '$[1].state.data.email_address',
    '$[3].state.data.email', '$[3].state.data.email_address',
  ]);
  const fixed = run(0, [...external, '--repair', mapping]);
  assert.equal(fixed.repair.mapping.length, 1);
  run(2, [...external, '--repair', mapping]); // never overwrite an existing file
  // Start a new external process with the generated configuration. No runner-side mapping.
  assert.equal(run(0, external, true).passed, true);
  console.log('PASS SDK, stale data detection, external app, bounded repair and independent replay');
} finally {
  for (const file of [join(root, 'app.mjs'), adapter, mapping]) {
    await unlink(file).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
  await rmdir(root);
}
