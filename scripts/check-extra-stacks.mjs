import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { createUserEntityService } from '@fae/core';
import { createOrderEntityService } from '@fae/order';

const children = [];

async function start(command, args, options = {}) {
  const child = spawn(command, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'], ...options });
  children.push(child);
  const lines = createInterface({ input: child.stdout });
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(command + ' startup timed out')), 60000);
    child.on('error', error => { clearTimeout(timeout); reject(error); });
    child.once('exit', code => { clearTimeout(timeout); reject(new Error(command + ' exited ' + code)); });
    lines.on('line', line => {
      const match = /^FAE_PORT=(\d+)$/.exec(line);
      if (match) {
        clearTimeout(timeout);
        resolve('http://127.0.0.1:' + match[1]);
      } else console.log(line);
    });
  });
}

async function stop(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode) return;
  const exit = once(child, 'exit');
  const timeout = setTimeout(() => child.kill('SIGKILL'), 10000);
  try {
    child.stdin.end();
    const [code] = await exit;
    assert.equal(code, 0, 'Fixture failed to shut down cleanly');
  } finally {
    clearTimeout(timeout);
  }
}

function services(base) {
  const read = resource => async (id, signal) => {
    const timeout = AbortSignal.timeout(10000);
    const result = await fetch(base + '/' + resource + '/' + encodeURIComponent(id), {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    const body = await result.json();
    if (!result.ok) throw { code: body.code, message: 'HTTP ' + result.status, diagnostic: body.diagnostic };
    return body;
  };
  return {
    users: createUserEntityService({ provider: { fetchRawUser: read('users') } }),
    orders: createOrderEntityService({ fetchRaw: read('orders') }),
  };
}

async function checkSpring(base) {
  const { users, orders } = services(base);
  for (const id of ['1', 'extra']) {
    assert.deepEqual(await users.fetch(id), { id, name: '小華', email: id + '@example.com' });
  }
  assert.deepEqual(await orders.fetch('1'), {
    id: '1', shipped: false, totalCents: 175, items: [{ sku: '茶', cents: 125 }, { sku: 'B', cents: 50 }],
  });
  for (const [service, code] of [[users, 'USER_NOT_FOUND'], [orders, 'ORDER_NOT_FOUND']]) {
    await assert.rejects(service.fetch('missing'), { code, message: 'HTTP 404' });
  }
  for (const [service, id, path, expected, actual] of [
    [users, 'renamed', '$.email_address', 'string', 'missing'],
    [users, 'wrong', '$.id', 'string', 'number'],
    [orders, 'wrong', '$.items[0].cents', 'number', 'string'],
  ]) {
    await assert.rejects(service.fetch(id), error => {
      const d = error.diagnostic;
      assert.equal(error.code, service === users ? 'INVALID_USER_RAW' : 'INVALID_ORDER_RAW');
      assert.equal(error.message, 'HTTP 500');
      assert.deepEqual([d.code, d.path, d.expected, d.actual], ['FAE110', path, expected, actual]);
      assert.ok(d.help.includes(path) && d.help.includes(expected));
      return true;
    });
  }
  console.log('PASS Spring Boot User and Order services, typed errors and missing records');
}

try {
  const spring = process.env.FAE_SPRING_URL ?? await start('java', ['-jar', 'examples/spring/target/fae-spring.jar']);
  await checkSpring(spring);
} finally {
  for (const child of children.reverse()) await stop(child);
}
