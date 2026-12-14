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
    const read = resource => async (id, signal) => {
      const timeout = AbortSignal.timeout(5000);
      const response = await fetch(`${base}/${resource}/${encodeURIComponent(id)}`, {
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      const data = await response.json();
      if (!response.ok) throw { code: data.code, message: `HTTP ${response.status}`, diagnostic: data.diagnostic };
      return data;
    };
    const service = createUserEntityService({ provider: { fetchRawUser: read('users') } });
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
    const orders = createOrderEntityService({ fetchRaw: read('orders') });
    for (const [reader, id, code, path, expected, actual] of [
      [service, 'renamed', 'INVALID_USER_RAW', '$.email_address', 'string', 'missing'],
      [service, 'wrong', 'INVALID_USER_RAW', '$.id', 'string', 'number'],
      [orders, 'wrong', 'INVALID_ORDER_RAW', '$.items[0].cents', 'number', 'string'],
    ]) {
      await assert.rejects(reader.fetch(id), error => {
        assert.equal(error.code, code);
        assert.equal(error.message, 'HTTP 500');
        const d = error.diagnostic;
        assert.ok(d, `${framework} omitted a diagnostic for ${path}`);
        assert.deepEqual([d.code, d.path, d.expected, d.actual], ['FAE110', path, expected, actual]);
        assert.ok(d.help.includes(path) && d.help.includes(expected));
        return true;
      });
    }
    await assert.rejects(orders.fetch('missing'), { code: 'ORDER_NOT_FOUND', message: 'HTTP 404' });
    assert.deepEqual(await orders.fetch('1'), {
      id: '1', items: [{ sku: '茶', cents: 125 }, { sku: 'B', cents: 50 }], totalCents: 175, shipped: false,
    });
    console.log('PASS', framework, 'User selection, Order totals, missing and invalid responses');
  }
} finally {
  await db.disconnect();
}
