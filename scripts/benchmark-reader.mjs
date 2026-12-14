import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpus } from 'node:os';
import { performance } from 'node:perf_hooks';
import { diff } from '@faehq/verify';
import { sourceDocument } from '@faehq/verify/diagnostics';

const size = Number(process.env.FAE_ROWS || 2000);
const mode = process.argv[2];
const modes = ['memory', 'match', 'one', 'all'];
if (!Number.isSafeInteger(size) || size < 1) throw new Error('Expected positive FAE_ROWS');
if (!mode) {
  const results = modes.map(name => JSON.parse(execFileSync(process.execPath,
    ['--expose-gc', process.argv[1], name], { encoding: 'utf8' })));
  console.log(JSON.stringify({ revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    node: process.version, cpu: cpus()[0].model, platform: process.platform, size, results }, null, 2));
} else {
  assert.ok(modes.includes(mode));
  const rows = Array.from({ length: size }, (_, i) => ({
    action: 'detail', state: { status: 200, data: { id: i, title: 'Tea', views: 10 } },
  }));
  const spec = { version: 1, scenario: 'post-reader', steps: rows.map(({ action }) =>
    ({ action, expect: { status: 200 } })) };
  const candidate = structuredClone(rows);
  const changes = mode === 'all' ? size : mode === 'one' ? 1 : 0;
  for (let i = size - changes; i < size; i++) candidate[i].state.data.views++;
  const text = JSON.stringify(candidate, null, 2);
  const samplesMs = [];
  for (let i = -2; i < 7; i++) {
    global.gc();
    const start = performance.now();
    const source = mode === 'memory' ? undefined : sourceDocument(text, 'trace.json');
    const result = diff(spec, rows, source?.data ?? candidate, source);
    const elapsed = performance.now() - start;
    assert.equal(result.diagnostics.length, changes);
    if (changes) {
      const last = result.diagnostics.at(-1);
      assert.equal(last.path, '$[' + (size - 1) + '].state.data.views');
      assert.equal(last.line, text.split('\n').findLastIndex(line => line.includes('"views"')) + 1);
      assert.equal(last.column, 9);
    }
    if (i >= 0) samplesMs.push(Number(elapsed.toFixed(3)));
  }
  console.log(JSON.stringify({ mode, changes, samplesMs, medianMs: [...samplesMs].sort((a,b) => a-b)[3],
    peakRssMiB: Number((process.resourceUsage().maxRSS / 1024).toFixed(1)) }));
}
