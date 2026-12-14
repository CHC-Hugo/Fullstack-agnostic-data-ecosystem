import { readFile } from 'node:fs/promises';
import { createUserEntityService } from '@faehq/core';
import { describeError, pathKeys, render, sourceDocument } from '@faehq/verify/diagnostics';

const json = process.argv.includes('--json');
const files = process.argv.slice(2).filter(arg => arg !== '--json');
const diagnostics = [];
if (!files.length) {
  diagnostics.push({ code: 'FAE001', message: 'Usage: npm run check:user -- response.json [--json]' });
  process.exitCode = 2;
}
for (const file of files) {
  let source;
  try {
    source = sourceDocument(await readFile(file, 'utf8'), file);
    await createUserEntityService({ provider: { fetchRawUser: async () => source.data } }).fetch('sample');
    if (!json) console.log('PASS', file);
  } catch (error) {
    const d = describeError(error, source?.location(pathKeys(error.path ?? '$')) ?? { file });
    if (d.path === '$.email_address' && d.actual === 'missing' && typeof source?.data?.email === 'string') {
      Object.assign(d, source.location(['email']));
      d.help = 'If email is the intended address, map email to email_address in the provider.';
    }
    diagnostics.push(d);
    process.exitCode = 1;
  }
}
if (json) console.log(JSON.stringify({ passed: !diagnostics.length, diagnostics }));
else for (const d of diagnostics) console.error(render(d));
