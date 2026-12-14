import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createUserEntityService } from '@fae/core';
import { createHttpProvider, createHttpUserProvider } from '@fae/http';
import { createSqliteAdapter } from '@fae/adapter-sqlite';
import { createOrderEntityService } from '@fae/order';
import { capture, verify } from '@fae/verify';

const spec = JSON.parse(await readFile('contracts/behavior/provider-parity.json', 'utf8'));
const port = Number(process.argv[2]);
const apiPort = Number(process.argv[3]);
const endpoints = ['fastapi', 'django', 'flask'].map(name => [name, port]);
if (apiPort) endpoints.push(['minimal', apiPort], ['controllers', apiPort]);

function subscribeOnce(service, id) {
  const events = [];
  return new Promise(resolve => {
    service.subscribe(id, state => {
      events.push(state);
      if (state.status !== 'loading') resolve({ events });
    });
  });
}

function providerAdapter(base, reference) {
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
      if (action === 'user') assert.deepEqual(data, await reference.fetch(id));
      return { status: 'success', data };
    },
  };
}

const db = createSqliteAdapter();
try {
  const reference = createUserEntityService({ provider: db.provider });
  for (const id of ['1', 'extra']) {
    await db.repository.create({ id, user_name: '小華', email_address: id + '@example.com' });
  }
  for (const [framework, serverPort] of endpoints) {
    const base = `http://127.0.0.1:${serverPort}/${framework}`;
    const observations = await capture(spec, providerAdapter(base, reference));
    const result = verify(spec, observations, { exact: true });
    assert.deepEqual(result.diagnostics, [], framework + ' ' + JSON.stringify(result.diagnostics));
    console.log('PASS', framework, spec.scenario, result.steps, 'steps');
  }
} finally {
  await db.disconnect();
}
