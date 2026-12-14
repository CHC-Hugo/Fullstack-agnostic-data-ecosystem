import assert from 'node:assert/strict';
import { compareSchemas } from '@fae/verify/schema';
import member from '../examples/member.mjs';

const schema = member.toJSONSchema();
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
