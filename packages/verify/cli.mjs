#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { describeError, render, sourceDocument } from './diagnostics.mjs';
import { parseSpec } from './spec.mjs';
import { capture, diff, verify } from './index.mjs';

async function load(file) {
  return sourceDocument(await readFile(file, 'utf8'), file);
}

const json = process.argv.includes('--json');
try {
  const { values } = parseArgs({ options: {
    spec: { type: 'string' }, trace: { type: 'string' }, adapter: { type: 'string' },
    baseline: { type: 'string' }, record: { type: 'string' }, json: { type: 'boolean' },
  } });
  if (!values.spec || Boolean(values.trace) === Boolean(values.adapter)) {
    throw new Error('Usage: fae-verify --spec scenario.json (--trace states.json | --adapter trusted.mjs) [--baseline previous.json] [--record new.json] [--json]');
  }
  const document = await load(values.spec);
  const spec = parseSpec(document.data, document);
  const source = values.trace && await load(values.trace);
  const trace = source ? source.data : await capture(spec, await import(pathToFileURL(values.adapter).href));
  const baseline = values.baseline && (await load(values.baseline)).data;
  const result = values.baseline ? diff(spec, baseline, trace, source) : verify(spec, trace, { source });
  if (values.record) await writeFile(values.record, JSON.stringify(trace, null, 2) + '\n', { flag: 'wx' });
  if (json) console.log(JSON.stringify(result));
  else if (result.passed) console.log(`PASS ${spec.scenario} (${result.steps} steps)`);
  else for (const failure of result.diagnostics) console.error(render(failure));
  if (!result.passed) process.exitCode = 1;
} catch (error) {
  const diagnostic = describeError(error, { help: 'Check the file paths, input JSON and adapter exports.' });
  if (json) console.log(JSON.stringify({ passed: false, diagnostics: [diagnostic] }));
  else console.error(render(diagnostic));
  process.exitCode = 2;
}
