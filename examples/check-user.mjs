import { readFile } from 'node:fs/promises';
import { createUserEntityService } from '@fae/core';

const files = process.argv.slice(2);
if (!files.length) {
  console.error('Usage: npm run check:user -- response.json [another.json ...]');
  process.exitCode = 2;
}

for (const file of files) {
  const users = createUserEntityService({
    provider: { fetchRawUser: async () => JSON.parse(await readFile(file, 'utf8')) },
  });
  try {
    await users.fetch('sample');
    console.log(`PASS ${file}`);
  } catch (error) {
    const reason = error.cause instanceof SyntaxError ? 'Invalid JSON' : error.message;
    console.error(`FAIL ${file} [${error.code}] ${reason}`);
    process.exitCode = 1;
  }
}
