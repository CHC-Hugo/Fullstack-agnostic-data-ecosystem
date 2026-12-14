import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdtemp, readFile, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { behaviorSpec } from '@fae/verify/spec';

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
