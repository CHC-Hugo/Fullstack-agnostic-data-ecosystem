import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { createUserEntityService } from '@faehq/core';
import { createOrderEntityService } from './index.js';

const integration = it.runIf(process.env.FAE_TEST_DOTNET);

function validate(entity: string, payload: unknown) {
  const result = spawnSync(process.env.FAE_TEST_DOTNET!, [entity], {
    input: JSON.stringify(payload), encoding: 'utf8', timeout: 5000,
  });
  if (result.error) throw result.error;
  if (result.status === 1) throw JSON.parse(result.stderr);
  if (result.status !== 0) throw new Error(result.stderr);
  return JSON.parse(result.stdout);
}

integration('reads a .NET validated User including Unicode and extra fields', async () => {
  const service = createUserEntityService({
    provider: {
      async fetchRawUser(id) {
        return validate('user', { id, user_name: '小華', email_address: 'a@example.com', extra: true });
      },
    },
  });
  await expect(service.fetch('1')).resolves.toEqual({ id: '1', name: '小華', email: 'a@example.com' });
});

function orders(cents: unknown) {
  return createOrderEntityService({
    fetchRaw: async id => validate('order', { id, items: [{ sku: '茶', cents }] }),
  });
}

integration('maps an Order after .NET validates its nested fields', async () => {
  await expect(orders(125).fetch('2')).resolves.toMatchObject({ totalCents: 125, shipped: false });
});

integration('explains the nested type mismatch before Order mapping', async () => {
  await expect(orders('125').fetch('2')).rejects.toMatchObject({
    code: 'FAE110', path: '$.items[0].cents', expected: 'number', actual: 'string',
    help: expect.stringContaining('number'),
  });
});

integration('identifies a missing User field without returning its renamed value', async () => {
  const service = createUserEntityService({
    provider: { fetchRawUser: async id => validate('user', { id, user_name: 'A', email: 'private' }) },
  });
  await expect(service.fetch('1')).rejects.toMatchObject({
    code: 'FAE110', path: '$.email_address', expected: 'string', actual: 'missing',
    help: expect.stringContaining('email_address'),
  });
});
