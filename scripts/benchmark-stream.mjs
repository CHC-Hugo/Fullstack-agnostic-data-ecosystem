import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';

const rows = Number(process.env.FAE_ROWS ?? 10000);
assert.ok(Number.isSafeInteger(rows) && rows > 0);
const dir = mkdtempSync(join(tmpdir(), 'fae-stream-'));
const path = name => join(dir, name);
const save = (name, data) => writeFileSync(path(name), JSON.stringify(data));
const median = numbers => numbers.sort((a, b) => a - b)[Math.floor(numbers.length / 2)];
const hook = 'data:text/javascript,' + encodeURIComponent(
  'process.on("exit", () => console.error(process.resourceUsage().maxRSS))');
const cli = 'packages/verify/cli.mjs';
const suite = ['packages/verify/fae.mjs', 'verify', 'suite', path('suite.json'), '--cache-dir', path('cache')];
const results = [];
function measure(name, args, exit, check) {
  const samples = [];
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    const run = spawnSync(process.execPath, ['--import', hook, ...args],
      { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, timeout: 120000 });
    const ms = Number((performance.now() - start).toFixed(2));
    assert.equal(run.status, exit, run.error?.message || run.stderr || run.stdout.slice(0, 400));
    check(JSON.parse(run.stdout), i);
    const rss = Number(run.stderr.trim());
    assert.ok(rss > 0);
    samples.push({ ms, peakMiB: Number((rss / 1024).toFixed(2)) });
  }
  results.push({ name, samples, medianMs: median(samples.map(s => s.ms)),
    medianPeakMiB: median(samples.map(s => s.peakMiB)) });
}
try {
  const data = Array.from({ length: rows }, (_, id) => ({
    action: 'detail', state: { status: 200, data: { id, title: 'Tea', views: 10 } },
  }));
  save('spec.json', { version: 1, scenario: 'posts',
    steps: data.map(({ action }) => ({ action, expect: { status: 200 } })) });
  save('base.json', data);
  save('match.json', data);
  for (const row of data) row.state.data.views++;
  save('drift.json', data);
  for (const [file, count] of [['match', 0], ['drift', rows]]) {
    const common = [cli, '--spec', path('spec.json'), '--baseline', path('base.json'),
      '--trace', path(file + '.json'), '--json'];
    for (const [mode, flags] of [['standard', []], ['stream', ['--stream']], ['paged', ['--limit', '20']]]) {
      measure(file + '-' + mode, [...common, ...flags], count ? 1 : 0, result => {
        assert.equal(result.page?.total ?? result.diagnostics.length, count);
        assert.equal(result.diagnostics.length, mode === 'paged' ? Math.min(20, count) : count);
      });
    }
  }
  save('suite.json', [{ id: 'posts', spec: 'spec.json', trace: 'match.json', baseline: 'base.json' }]);
  const cold = spawnSync(process.execPath, suite, { encoding: 'utf8' });
  assert.equal(cold.status, 0);
  assert.equal(JSON.parse(cold.stdout).checks[0].reused, false);
  measure('cached-match', suite, 0, result => assert.equal(result.checks[0].reused, true));
  console.log(JSON.stringify({ revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    rows, platform: process.platform, cpu: cpus()[0].model.trim(), node: process.version, results }, null, 2));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
