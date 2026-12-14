import { createServer, type RequestListener } from 'node:http';
import { once } from 'node:events';
import { createUserEntityService } from '@faehq/core';
import { expect, it } from 'vitest';
import { createHttpUserProvider, type HttpOptions } from './index.js';

async function withUsers(
  handler: RequestListener,
  run: (users: ReturnType<typeof createUserEntityService>) => Promise<void>,
  options: Omit<HttpOptions, 'collection'> = {},
) {
  const server = createServer(handler).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected a TCP port');
    const collection = `http://127.0.0.1:${address.port}/users/`;
    await run(createUserEntityService({ provider: createHttpUserProvider({ collection, ...options }) }));
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

it('reads a scoped user whose id contains reserved URL characters', async () => {
  await withUsers((req, res) => {
    if (req.headers['x-project'] !== 'demo' || req.url !== '/users/a%2Fb%3F%23') {
      res.writeHead(404).end();
      return;
    }
    res.end(JSON.stringify({ id: 'a/b?#', user_name: 'Ada', email_address: 'ada@example.com' }));
  }, async users => {
    await expect(users.fetch('a/b?#')).resolves.toEqual({ id: 'a/b?#', name: 'Ada', email: 'ada@example.com' });
  }, { headers: { 'x-project': 'demo' } });
});

it('distinguishes transport failure, timeout and caller cancellation', async () => {
  await withUsers((_, res) => { res.writeHead(200).write('{'); }, async users => {
    const controller = new AbortController();
    const pending = users.fetch('1', controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: 'ABORTED' });
    await expect(users.fetch('2')).rejects.toMatchObject({ code: 'HTTP_TIMEOUT' });
  }, { timeoutMs: 75 });
  const users = createUserEntityService({
    provider: createHttpUserProvider({ collection: '/users', fetch: async () => { throw new TypeError('offline'); } }),
  });
  await expect(users.fetch('3')).rejects.toMatchObject({ code: 'HTTP_NETWORK' });
});

it('retains a remote diagnostic without copying the error body into the message', async () => {
  const details = { path: '$.id', expected: 'string', actual: 'number', help: 'Return id as string' };
  const diagnostic = { code: 'FAE110', ...details };
  await withUsers((_, res) => {
    res.writeHead(422).end(JSON.stringify({ code: 'INVALID_USER_RAW', message: 'private data', diagnostic }));
  }, async users => {
    await expect(users.fetch('1')).rejects.toEqual({
      code: 'INVALID_USER_RAW', message: 'HTTP 422', status: 422, diagnosticCode: 'FAE110', ...details,
    });
  });
});

it('distinguishes a missing entity, a malformed success body and a contract violation', async () => {
  await withUsers((req, res) => {
    if (req.url === '/users/missing') res.writeHead(404).end('Not found');
    else if (req.url === '/users/invalid') res.end('<html>');
    else res.end('{}');
  }, async users => {
    await expect(users.fetch('missing')).rejects.toMatchObject({ code: 'HTTP_404', status: 404 });
    await expect(users.fetch('invalid')).rejects.toMatchObject({ code: 'HTTP_INVALID_JSON' });
    await expect(users.fetch('bad-shape')).rejects.toMatchObject({ code: 'INVALID_USER_RAW', path: '$.id' });
    await expect(users.fetch('..')).rejects.toMatchObject({ code: 'HTTP_INVALID_ID' });
  });
});
