import { readFile } from 'node:fs/promises';
import { describeError, sourceDocument } from './diagnostics.js';
import { plan, verifyChange } from './plan.js';

async function load(file: string) {
  return sourceDocument(await readFile(file, 'utf8'), file).data;
}

try {
  const [command, action, ...args] = process.argv.slice(2);
  if (command === 'discover' && action && [1, 2].includes(args.length)) {
    const { discover } = await import('./discovery.js');
    const report = await discover(await load(action), action, args[0], args[1] ? await load(args[1]) : []);
    console.log(JSON.stringify(report, null, 2));
    if (report.status === 'review') process.exitCode = 2;
  } else if (command === 'baseline' && action === 'minimize' && [4, 5].includes(args.length)) {
    const { minimize } = await import('./minimize.js');
    const result = await minimize(await load(args[0]), args[1], args[2], args[3], Number(args[4] ?? 64));
    console.log(JSON.stringify(result, null, 2));
    if (result.status !== 'minimized') process.exitCode = 2;
  } else if (command === 'baseline' && action === 'capture' && args.length === 3) {
    const { captureDraft } = await import('./baseline.js');
    console.log(JSON.stringify(await captureDraft(await load(args[0]), args[1], args[2])));
  } else if (command === 'baseline' && action === 'compare' && args.length === 3) {
    const { comparePair } = await import('./baseline.js');
    const result = await comparePair(await load(args[0]), args[1], args[2]);
    console.log(JSON.stringify({ ...result, replay: ['fae', command, action, ...args] }, null, 2));
    if (result.status !== 'passed') process.exitCode = 1;
  } else if (command === 'migrate' && action === 'plan' && [2, 3].includes(args.length)) {
    const [before, after, manifest] = await Promise.all(args.map(load));
    const report = plan(before, after, manifest);
    console.log(JSON.stringify(report, null, 2));
    if (report.status === 'breaking') process.exitCode = 1;
  } else if (command === 'verify' && action === 'suite' &&
      (args.length === 1 || (args.length === 3 && args[1] === '--cache-dir' && args[2]))) {
    const { verifySuite } = await import('./suite.js');
    const report = await verifySuite(await load(args[0]), args[0], args[2]);
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.status === 'passed' ? 0 : report.status === 'review' ? 2 : 1;
  } else if (command === 'verify' && action === 'change' && args.length === 1) {
    const report = verifyChange(await load(args[0]));
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.status === 'passed' ? 0 : report.status === 'review' ? 2 : 1;
  } else if (command === 'generate' && args.length === 2) {
    const { writeModels } = await import('./generate.js');
    console.log(JSON.stringify(await writeModels(await load(action), args[0], args[1])));
  } else {
    throw new Error('Usage: fae discover targets.json new-manifest.json [manual.json] | fae baseline minimize reviewed.json old.mjs new.mjs reduced.json [budget] | fae baseline capture actions.json adapter.mjs draft.json | fae baseline compare reviewed.json old.mjs new.mjs | fae migrate plan baseline.json candidate.json [consumers.json] | fae generate schema.json Model new-directory | fae verify change evidence.json | fae verify suite cases.json [--cache-dir directory]');
  }
} catch (error) {
  console.error(JSON.stringify({ status: 'review', diagnostics: [describeError(error)] }));
  process.exitCode = 2;
}
