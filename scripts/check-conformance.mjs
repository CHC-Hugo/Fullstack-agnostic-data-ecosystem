import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const cases = JSON.parse(await readFile('contracts/conformance/behavior-v1.json', 'utf8'));
assert.equal(new Set(cases.map(c => c.id)).size, cases.length);
const dir = await mkdtemp(join(tmpdir(), 'fae-conformance-'));
const runners = [
  [process.execPath, 'packages/verify/cli.mjs'],
  [process.env.PYTHON || 'python', 'python/fae_behavior.py', '-I', '-S'],
];
try {
  for (const [bin, script, ...options] of runners) {
    for (const fixture of cases) {
      const args = [...options, script, '--json'];
      for (const key of ['spec', 'trace', 'baseline']) {
        if (!Object.hasOwn(fixture, key)) continue;
        const path = join(dir, key + '.json');
        await writeFile(path, JSON.stringify(fixture[key]));
        args.push('--' + key, path);
      }
      const result = spawnSync(bin, args, { encoding: 'utf8', timeout: 15000 });
      const label = script + ' / ' + fixture.id;
      if (result.error) throw result.error;
      assert.doesNotMatch(result.stdout + result.stderr, /hidden-alpha|hidden-beta/, label);
      assert.equal(result.status, fixture.exit, label + ' ' + result.stderr);
      const report = JSON.parse(result.stdout);
      assert.equal(report.passed, fixture.exit === 0, label);
      const rows = report.diagnostics.map(d => fixture.exit === 2 ? [d.code] : [d.code, d.step, d.path]);
      assert.deepEqual(rows.sort(), [...fixture.diagnostics].sort(), label);
      if (fixture.exit !== 2) {
        assert.equal(report.steps, fixture.spec.steps.length, label);
        assert.equal(report.scenario, fixture.spec.scenario, label);
      }
    }
    console.log('PASS', script, cases.length, 'behavior v1 fixtures');
  }
} finally {
  await rm(dir, { recursive: true, force: true });
}
