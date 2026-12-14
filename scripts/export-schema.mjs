import { pathToFileURL } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { toRawSchema } from '@faehq/core';

const [source, target] = process.argv.slice(2);
if (!source || !target?.endsWith('.json')) {
  console.error('Usage: npm run contract:export -- contract.mjs output.json');
  process.exitCode = 2;
} else {
  const { default: contract } = await import(pathToFileURL(source).href);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, JSON.stringify(toRawSchema(contract), null, 2) + '\n');
}
