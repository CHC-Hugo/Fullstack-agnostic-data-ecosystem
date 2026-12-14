import assert from 'node:assert/strict';
import { createUserEntityService } from '@fae/core';
import { createSqliteAdapter } from '@fae/adapter-sqlite';
import { createOrderEntityService } from '@fae/order';

const port = Number(process.argv[2]);
const apiPort = Number(process.argv[3]);
const endpoints = ['fastapi', 'django', 'flask'].map(name => [name, port]);
if (apiPort) endpoints.push(['minimal', apiPort], ['controllers', apiPort]);
const db = createSqliteAdapter();
try {
  const reference = createUserEntityService({ provider: db.provider });
  for (const id of ['1', 'extra']) {
    await db.repository.create({ id, user_name: '小華', email_address: id + '@example.com' });
  }
  for (const [framework, serverPort] of endpoints) {
    const base = `http://127.0.0.1:${serverPort}/${framework}`;
    const service = createUserEntityService({
      provider: {
        async fetchRawUser(id, signal) {
          const url = `${base}/users/${encodeURIComponent(id)}`;
          const timeout = AbortSignal.timeout(5000);
          const response = await fetch(url, {
            signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
          });
          const data = await response.json();
          if (!response.ok) throw { code: data.code, message: `HTTP ${response.status}` };
          return data;
        },
      },
    });
    for (const id of ['1', 'extra']) {
      assert.deepEqual(await service.fetch(id), await reference.fetch(id));
    }
    const states = [];
    await new Promise(resolve => {
      service.subscribe('1', state => {
        states.push(state);
        if (state.status !== 'loading') resolve();
      });
    });
    assert.deepEqual(states, [
      { status: 'loading', data: null, error: null },
      { status: 'success', data: await reference.fetch('1'), error: null },
    ]);
    await assert.rejects(service.fetch('missing'), { code: 'USER_NOT_FOUND', message: 'HTTP 404' });
    for (const id of ['renamed', 'wrong']) {
      await assert.rejects(service.fetch(id), { code: 'INVALID_USER_RAW', message: 'HTTP 500' });
    }
    if (serverPort === apiPort) {
      const response = await fetch(base + '/orders/wrong', { signal: AbortSignal.timeout(5000) });
      const { diagnostic } = await response.json();
      assert.equal(diagnostic.path, '$.items[0].cents');
      assert.equal(diagnostic.expected, 'number');
      assert.equal(diagnostic.actual, 'string');
      assert.match(diagnostic.help, /number/);
    }
    const orders = createOrderEntityService({
      async fetchRaw(id) {
        const response = await fetch(`${base}/orders/${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(5000) });
        const data = await response.json();
        if (!response.ok) throw { code: data.code, message: `HTTP ${response.status}` };
        return data;
      },
    });
    await assert.rejects(orders.fetch('missing'), { code: 'ORDER_NOT_FOUND', message: 'HTTP 404' });
    await assert.rejects(orders.fetch('wrong'), { code: 'INVALID_ORDER_RAW', message: 'HTTP 500' });
    assert.deepEqual(await orders.fetch('1'), {
      id: '1', items: [{ sku: '茶', cents: 125 }, { sku: 'B', cents: 50 }], totalCents: 175, shipped: false,
    });
    console.log('PASS', framework, 'User selection, Order totals, missing and invalid responses');
  }
} finally {
  await db.disconnect();
}
