import assert from 'node:assert/strict';
import { compareSchemas } from '@faehq/verify/schema';
import member from '../examples/member.mjs';
import { Member } from '../examples/member.mjs';
import { plan } from '@faehq/verify/plan';

const schema = member.toJSONSchema();
const additive = plan(Member.toJSONSchema(), schema);
assert.equal(additive.status, 'compatible');
assert.equal(additive.changes[0].storage, 'ID list or indexed join table');
const required = structuredClone(schema);
required.required.push('phone');
const report = plan(schema, required, [
  { name: 'Profile', paths: ['$.phone'], scenarios: ['profile'] },
  { name: 'Names', paths: ['$.display_name'] },
]);
assert.deepEqual(report.replay, ['profile']);
assert.equal(report.changes[0].risk, 'breaking');
assert.equal(compareSchemas(schema, schema).status, 'compatible');
const contact = {
  type: 'object', properties: { phone: { $ref: '#/$defs/phone' } },
  $defs: { phone: { anyOf: [{ type: 'string', minLength: 3, maxLength: 15 }, { type: 'null' }], default: null } },
};
assert.equal(compareSchemas(contact, contact).status, 'compatible');
const changed = structuredClone(contact);
changed.$defs.phone.anyOf[0].maxLength = 10;
assert.equal(compareSchemas(contact, changed).status, 'breaking');
for (const bad of [{ $ref: '#' }, { $ref: 'https://example.com/test' }, { type: 'string', pattern: '[' }]) {
  assert.throws(() => compareSchemas(bad, bad), { code: 'FAE100' });
}
console.log('PASS declaration compatibility, nullable types, bounded strings, local refs and review');
