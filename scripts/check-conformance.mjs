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
  [process.execPath, 'packages/verify/cli.mjs', '--stream'],
  [process.env.PYTHON || 'python', 'python/fae_behavior.py', '-I', '-S'],
];
try {
  for (const [bin, script, ...options] of runners) {
    const stream = options.includes('--stream');
    const command = stream ? [script, '--batch-size', '2'] : [...options, script];
    const spec = '{"scenario":"probe","version":1,"steps":[{"action":"a","expect":{"value":0}}]}';
    const trace = '[{"action":"a","state":{"value":0}}]';
    async function probe(files, extra = []) {
      const args = [...command, '--json', ...extra];
      for (const [key, raw] of Object.entries({ spec, trace, ...files })) {
        const path = join(dir, key + '.json');
        await writeFile(path, raw);
        args.push('--' + key, path);
      }
      const result = spawnSync(bin, args, { encoding: 'utf8', timeout: 15000 });
      if (result.error) throw result.error;
      return { exit: result.status, ...JSON.parse(result.stdout) };
    }
    for (const key of ['trace', 'spec', 'baseline']) {
      const raw = key === 'spec' ? spec : trace;
      const reserved = await probe({ [key]: raw.replace('"value":0', '"value":0,"nested":[{"__prot\\u006f__":{}}]') });
      assert.equal(reserved.exit, 2, script + ' reserved key in ' + key);
      assert.equal(reserved.diagnostics[0].code, 'FAE001');
      const invalid = await probe({ [key]: raw.replace('"value":0', '"value":0,"extra":[1e999]') });
      assert.equal(invalid.exit, 2, script + ' overflow in ' + key);
      assert.equal(invalid.diagnostics[0].code, 'FAE001');
      assert.equal(invalid.diagnostics[0].reason, 'non-finite');
      assert.equal(invalid.diagnostics[0].suggestion.kind, 'check-number-range');
      const duplicate = await probe({ [key]: raw.replace('"value":0', '"value":1,\n"\\u0076alue":0') });
      assert.equal(duplicate.exit, 2, script + ' duplicate in ' + key);
      const issue = duplicate.diagnostics[0];
      assert.equal(issue.code, 'FAE001');
      assert.equal(issue.line, 2);
      assert.equal(issue.column, 1);
      assert.equal(issue.first.line, 1);
      assert.equal(issue.first.column, raw.indexOf('"value"') + 1);
    }
    const record = join(dir, 'signed.json');
    const signed = await probe({ trace: trace.replace('"value":0', '"value":-0') },
      bin === process.execPath && !stream ? ['--record', record] : []);
    assert.equal(signed.exit, 1);
    assert.match(signed.diagnostics[0].actual, /^-0(?:\.0)?$/);
    assert.equal(signed.diagnostics[0].reason, 'signed-zero');
    assert.equal(signed.diagnostics[0].suggestion.kind, 'check-number-normalization');
    assert.match(signed.diagnostics[0].help, /negative zero/i);
    const human = spawnSync(bin, [...command, '--spec', join(dir, 'spec.json'),
      '--trace', join(dir, 'trace.json')], { encoding: 'utf8' });
    assert.equal(human.status, 1);
    assert.match(human.stderr, /Signed zero mismatch/);
    assert.match(human.stderr, /\^\^/);
    if (bin === process.execPath && !stream) assert.ok(Object.is(JSON.parse(await readFile(record, 'utf8'))[0].state.value, -0));
    for (const fixture of cases) {
      const args = [...command, '--json'];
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
    console.log('PASS', command.join(' '), cases.length, 'behavior v1 fixtures');
  }
} finally {
  await rm(dir, { recursive: true, force: true });
}
