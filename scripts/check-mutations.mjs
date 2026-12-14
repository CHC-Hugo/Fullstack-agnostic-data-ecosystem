import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { properties } from './check-properties.mjs';

// One semantic change per copy of the built reader. A missing site, import
// error or crashed runner fails this check without counting as a detection.
const mutations = [
  ['allow new baseline keys', 'if (exact)', 'if (false)'],
  ['reject additional fields', 'exact = false', 'exact = true'],
  ['ignore action changes', '!step || step.action !== row.action', '!step'],
  ['ignore extra actions', 'Math.max(steps.length, trace.length)', 'steps.length'],
  ['zero-based step numbers', 'step: offset + index + 1', 'step: offset + index'],
  ['ignore array order', 'expected.forEach((value, i)', '[].forEach((value, i)'],
  ['misclassify incomplete evidence', "code: 'FAE001', path: jsonPath([offset + trace.length])", "code: 'FAE202', path: jsonPath([offset + trace.length])"],
  ['trust a failing baseline', 'if (!evaluate(spec, baseline, undefined, false).passed)', 'if (false)'],
  ['treat missing as null', 'Object.hasOwn(actual, key) ? actual[key] : undefined', 'Object.hasOwn(actual, key) ? actual[key] : null'],
];
const dist = 'packages/verify/dist';
const reader = await readFile(join(dist, 'engine.js'), 'utf8');
const dir = await mkdtemp('packages/verify/.mutants-');
const survivors = [];
try {
  const base = pathToFileURL(join(process.cwd(), dist)).href;
  const source = reader.replaceAll("from './", "from '" + base + '/');
  async function load(name, content) {
    const path = join(dir, name + '.mjs');
    await writeFile(path, content);
    return import(pathToFileURL(path).href);
  }
  properties(await load('control', source));
  for (const [i, [label, before, after]] of mutations.entries()) {
    assert.equal(source.split(before).length, 2, 'Update mutation site for ' + label);
    const reader = await load(String(i), source.replace(before, after));
    try {
      properties(reader);
      survivors.push(label);
    } catch (error) {
      if (!(error instanceof assert.AssertionError)) throw error;
      console.log('Detected', label);
    }
  }
} finally {
  await rm(dir, { recursive: true, force: true });
}
console.log(mutations.length - survivors.length, 'of', mutations.length, 'targeted mutations detected');
assert.deepEqual(survivors, [], 'Surviving mutations: ' + survivors.join(', '));
