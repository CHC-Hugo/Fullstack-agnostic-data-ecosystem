import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { generate, writeModels } from '../packages/verify/dist/generate.js';
import member from '../examples/member.mjs';

const out = process.argv[2];
const raw = JSON.parse(await readFile('contracts/order.v1.json'));
await mkdir(out);
for (const [name, schema] of [['Order', raw], ['Member', member.toJSONSchema()]]) {
  const target = join(out, name);
  await writeModels(schema, name, target);
  await assert.rejects(writeModels(schema, name, target), { code: 'EEXIST' });
  const api = JSON.parse(await readFile(join(target, 'openapi.json')));
  assert.deepEqual(api.components.schemas[name], schema);
}
assert.throws(() => generate(raw, '../Order'));
assert.throws(() => generate({ type:'object', properties: { 'bad-key': {type:'number'} } }, 'Demo'));
await writeFile(join(out, 'Models.csproj'), '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>');
console.log('PASS generated models and OpenAPI, refused invalid names and existing targets');
