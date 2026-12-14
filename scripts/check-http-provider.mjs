import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createUserEntityService } from '@faehq/core';
import { createHttpProvider, createHttpUserProvider } from '@faehq/http';
import { createSqliteAdapter } from '@faehq/adapter-sqlite';
import { createOrderEntityService } from '@faehq/order';
import { capture, verify } from '@faehq/verify';

const spec = JSON.parse(await readFile(new URL('../contracts/behavior/provider-parity.json', import.meta.url), 'utf8'));

function subscribeOnce(service, id) {
  const events = [];
  return new Promise(resolve => {
    service.subscribe(id, state => {
      events.push(state);
      if (state.status !== 'loading') resolve({ events });
    });
  });
}

export function providerAdapter(base, reference) {
  const users = createUserEntityService({
    provider: createHttpUserProvider({ collection: base + '/users', timeoutMs: 5000 }),
  });
  const orders = createOrderEntityService(createHttpProvider({ collection: base + '/orders', timeoutMs: 5000 }));
  return {
    async perform(action, id) {
      if (action === 'subscribe') return subscribeOnce(users, id);
      if (action !== 'user' && action !== 'order') throw new Error('Unknown action ' + action);
      let data;
      try {
        data = await (action === 'user' ? users : orders).fetch(id);
      } catch (error) {
        const { code, message, diagnosticCode, path, expected, actual, help } = error;
        if (!diagnosticCode) return { status: 'error', code, message };
        assert.ok(help?.includes(path) && help.includes(expected), 'Missing actionable field hint');
        return { status: 'error', code, message, diagnosticCode, path, expected, actual };
      }
      if (action === 'user' && reference) assert.deepEqual(data, await reference.fetch(id));
      return { status: 'success', data };
    },
  };
}

export async function checkProvider(base) {
  const db = createSqliteAdapter();
  try {
    const reference = createUserEntityService({ provider: db.provider });
    for (const id of ['1', 'extra']) {
      await db.repository.create({ id, user_name: '小華', email_address: id + '@example.com' });
    }
    const observations = await capture(spec, providerAdapter(base, reference));
    const result = verify(spec, observations, { exact: true });
    assert.deepEqual(result.diagnostics, [], spec.scenario + ' ' + JSON.stringify(result.diagnostics));
    return result;
  } finally {
    await db.disconnect();
  }
}
