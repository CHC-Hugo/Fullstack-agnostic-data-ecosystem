import { readFile } from 'node:fs/promises';
import { describeError, render, sourceDocument } from '@faehq/verify/diagnostics';
import { compareSchemas } from '@faehq/verify/schema';

const json = process.argv.includes('--json');
try {
  const args = process.argv.slice(2).filter(arg => arg !== '--json');
  if (args.length !== 2 || args[0] === '-') throw new Error('Usage: npm run contract:diff -- baseline.json candidate.json [--json]');
  const before = sourceDocument(await readFile(args[0], 'utf8'), args[0]);
  let text = '';
  if (args[1] === '-') {
    process.stdin.setEncoding('utf8');
    for await (const chunk of process.stdin) text += chunk;
  } else text = await readFile(args[1], 'utf8');
  const after = sourceDocument(text, args[1]);
  const result = compareSchemas(before.data, after.data, after, before);
  if (json) console.log(JSON.stringify(result));
  else if (!result.diagnostics.length) console.log('PASS', args[1]);
  else for (const d of result.diagnostics) console.error('BREAKING', render(d));
  if (result.diagnostics.length) process.exitCode = 1;
} catch (error) {
  const d = describeError(error, { help: 'Check the input files and schema definitions.' });
  if (json) console.log(JSON.stringify({ status: 'review', diagnostics: [d] }));
  else console.error('REVIEW', render(d));
  process.exitCode = 2;
}
