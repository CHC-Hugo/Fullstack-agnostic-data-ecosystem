#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { describeError, sourceDocument } from './diagnostics.mjs';
import { plan } from './plan.mjs';

async function load(file) {
  return sourceDocument(await readFile(file, 'utf8'), file).data;
}

try {
  const [command, action, ...args] = process.argv.slice(2);
  if (command === 'migrate' && action === 'plan' && [2, 3].includes(args.length)) {
    const report = plan(...await Promise.all(args.map(load)));
    console.log(JSON.stringify(report, null, 2));
    if (report.status === 'breaking') process.exitCode = 1;
  } else {
    throw new Error('Usage: fae migrate plan baseline.json candidate.json [consumers.json]');
  }
} catch (error) {
  console.error(JSON.stringify({ status: 'review', diagnostics: [describeError(error)] }));
  process.exitCode = 2;
}
