import assert from 'node:assert/strict';
import { createUserEntityService } from '@fae/core';
import { createSqliteAdapter } from '@fae/adapter-sqlite';

const port = Number(process.argv[2]);
const db = createSqliteAdapter();
try {
  const reference = createUserEntityService({ provider: db.provider });
  for (const id of ['1', 'extra']) {
    await db.repository.create({ id, user_name: '小華', email_address: id + '@example.com' });
  }
  for (const framework of ['fastapi', 'django', 'flask']) {
    const service = createUserEntityService({
      provider: {
        async fetchRawUser(id, signal) {
          const url = `http://127.0.0.1:${port}/${framework}/users/${encodeURIComponent(id)}`;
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
    console.log('PASS', framework, 'valid, extra, subscription, missing, renamed, wrong type');
  }
} finally {
  await db.disconnect();
}
