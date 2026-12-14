import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { describeError, render, sourceDocument } from './diagnostics.js';
import { parseSpec } from './spec.js';
import { evidenceJSON } from './evidence.js';
import { capture, diff, verify } from './index.js';
import { mapTrace, proposeRepair } from './repair.js';

async function load(file: string) {
  return sourceDocument(await readFile(file, 'utf8'), file);
}

const json = process.argv.includes('--json');
async function run(): ReturnType<typeof import('./stream.js').verifyFile> {
  const { values } = parseArgs({ options: {
    spec: { type: 'string' }, trace: { type: 'string' }, adapter: { type: 'string' },
    baseline: { type: 'string' }, record: { type: 'string' }, json: { type: 'boolean' },
    repair: { type: 'string' }, mapping: { type: 'string' },
    stream: { type: 'boolean' }, 'batch-size': { type: 'string' },
    limit: { type: 'string' }, offset: { type: 'string' },
  } });
  if (!values.spec || Boolean(values.trace) === Boolean(values.adapter)) {
    throw new Error('Usage: fae-verify --spec scenario.json (--trace states.json | --adapter trusted.mjs) [--baseline previous.json] [--record new.json] [--json]');
  }
  if (values.offset !== undefined && values.limit === undefined) throw new Error('--offset requires --limit');
  if (values.stream || values['batch-size'] !== undefined || values.limit !== undefined) {
    if (!values.trace || values.record || values.mapping || values.repair) {
      throw new Error('Use --stream with a recorded trace and no transformations.');
    }
    const { verifyFile, readScenario } = await import('./stream.js');
    const spec = await readScenario(values.spec);
    const page = values.limit === undefined ? undefined : {
      limit: Number(values.limit), offset: Number(values.offset ?? 0),
    };
    return verifyFile(spec, values.trace, values.baseline, Number(values['batch-size'] ?? 64), page);
  }
  const spec = await load(values.spec).then(doc => parseSpec(doc.data, doc));
  const source = values.trace ? await load(values.trace) : undefined;
  if (values.repair && values.mapping) throw new Error('Choose either --repair or --mapping');
  const original = source ? source.data : await capture(spec, await import(pathToFileURL(values.adapter!).href));
  const proposal = values.repair ? proposeRepair(spec, original) : undefined;
  const rules = values.mapping ? (await load(values.mapping)).data : proposal?.mapping;
  const trace = rules ? mapTrace(spec, original, rules) : original;
  const baseline = values.baseline && (await load(values.baseline)).data;
  const result = values.baseline ? diff(spec, baseline, trace, source) : verify(spec, trace, { source });
  if (values.repair && result.passed && rules.length) {
    if (!values.repair.endsWith('.json')) throw new Error('Use a new .json file for the mapping');
    await writeFile(values.repair, JSON.stringify(rules, null, 2) + '\n', { flag: 'wx' });
    Object.assign(result, { repair: { file: values.repair, mapping: rules, before: proposal!.before.diagnostics } });
    if (!json) console.log('Verified mapping written to', values.repair);
  }
  if (values.record) await writeFile(values.record, evidenceJSON(trace) + '\n', { flag: 'wx' });
  return result;
}
try {
  const result = await run();
  if (json) console.log(JSON.stringify(result));
  else if (result.passed) console.log(`PASS ${result.scenario} (${result.steps} steps)`);
  else {
    for (const failure of result.diagnostics) console.error(render(failure));
    if (result.page) {
      const { offset, total, hasMore, limit } = result.page;
      console.error(`FAIL · ${result.diagnostics.length} of ${total} diagnostics at offset ${offset}` +
        (hasMore ? ` · next --limit ${limit} --offset ${offset + limit}` : ''));
    }
  }
  if (!result.passed) process.exitCode = 1;
} catch (error) {
  const diagnostic = describeError(error, { help: 'Check the file paths, input JSON and adapter exports.' });
  if (json) console.log(JSON.stringify({ passed: false, diagnostics: [diagnostic] }));
  else console.error(render(diagnostic));
  process.exitCode = 2;
}
