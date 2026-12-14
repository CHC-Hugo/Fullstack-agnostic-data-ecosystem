import { writeFile } from 'node:fs/promises';
import { userRawSchema } from '../dist/user-contract.js';

await writeFile(
  new URL('../dist/user-raw.schema.json', import.meta.url),
  JSON.stringify(userRawSchema, null, 2) + '\n',
);
