import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import legacy from 'legacy';
import { createApp } from './node_modules/candidate/lib/app.js';
import { Low, Memory } from 'lowdb';
import { capture, diff } from '@faehq/verify';
import { migrate, request, decode } from './migrate.mjs';

const posts = [
  { id: 1, title: 'Tea', views: 10 },
  { id: 2, title: 'Bread', views: 30 },
  { id: 3, title: 'Milk', views: 20 },
];
const comments = [{ id: 4, postId: 1, body: 'Green' }, { id: 5, postId: 2, body: 'Rye' }];
const updated = { ...posts[0], views: 40 };
const steps = [
  ['detail', '/posts/1', posts[0]],
  ['page', '/posts?_page=2&_limit=2', [posts[2]]],
  ['popular', '/posts?_sort=views&_order=desc', [posts[1], posts[2], posts[0]]],
  ['discussion', '/posts/1?_embed=comments', { ...posts[0], comments: [comments[0]] }],
  ['parent', '/comments/4?_expand=post', { ...comments[0], post: posts[0] }],
  ['update', '/posts/1', updated],
  ['read-back', '/posts/1', updated],
  ['missing', '/posts/999'],
].map(([action, input, data]) => ({
  action, input, expect: data ? { status: 200, data } : { status: 404 },
}));
const spec = { version: 1, scenario: 'post-reader-v1', steps };

async function run(mode) {
  const data = structuredClone({ posts, comments });
  const old = mode === 'legacy';
  const adapted = mode === 'adapted' || mode === 'missing-fk';
  if (adapted) migrate(data);
  if (mode === 'missing-fk') data.comments.forEach((row, i) => { row.postId = comments[i].postId; });
  const app = old ? legacy.create().use(legacy.router(data)) : createApp(new Low(new Memory(), data));
  const server = old ? app.listen(0, '127.0.0.1') : app.listen(0, undefined, '127.0.0.1');
  try {
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;
    return await capture(spec, { async perform(action, path) {
      const response = await fetch(base + (adapted ? request(path) : path), {
        signal: AbortSignal.timeout(5000),
        ...action === 'update' ? { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ views: 40 }) } : {},
      });
      const status = response.status;
      if (status === 404) {
        await response.text();
        return { status };
      }
      return { status, data: adapted ? decode(action, await response.text()) : await response.json() };
    } });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

async function stable(mode) {
  const trace = await run(mode);
  assert.deepEqual(await run(mode), trace, 'Unstable ' + mode);
  return trace;
}
const reference = await stable('legacy');
const raw = await stable('raw');
const adapted = await stable('adapted');
const partial = await stable('missing-fk');
const start = performance.now();
const delta = diff(spec, reference, raw);
const comparisonMs = performance.now() - start;
const actions = report => [...new Set(report.diagnostics.map(d => d.action))];
assert.deepEqual(actions(delta), steps.slice(0, 7).map(s => s.action));
assert.equal(delta.diagnostics.length, 15);
const control = diff(spec, reference, partial);
assert.deepEqual(actions(control), ['discussion', 'parent']);
assert.ok(control.diagnostics.some(d => d.path === '$[3].state.data.comments'));
assert.deepEqual(diff(spec, reference, adapted).diagnostics, []);
assert.throws(() => decode('detail', '{"id":"001"}'), /Unrepresentable/);
const report = { node: process.version, comparisonMs, spec, reference, raw, adapted,
  diagnostics: delta.diagnostics, foreignKeyControl: control.diagnostics };
await mkdir('dist', { recursive: true });
await writeFile('dist/json-server.json', JSON.stringify(report, null, 2) + '\n');
console.log({ changed: actions(delta), diagnostics: delta.diagnostics.length,
  foreignKeyControl: actions(control), matchedAfterMigration: steps.length, comparisonMs });
