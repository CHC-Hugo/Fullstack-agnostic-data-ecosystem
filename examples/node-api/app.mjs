import { createServer } from 'node:http';
import { once } from 'node:events';
import { z } from 'zod';
import { createSqliteAdapter } from '@faehq/adapter-sqlite';
import { createLedger } from './ledger.mjs';

const user = z.strictObject({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
  user_name: z.string().min(1),
  email_address: z.string().min(1),
});
const patch = user.omit({ id: true }).partial().refine(value => Object.keys(value).length > 0);

function fail(status, code) {
  throw { status, code };
}

async function json(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') fail(415, 'EXPECTED_JSON');
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 65536) fail(413, 'BODY_TOO_LARGE');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()); }
  catch { fail(400, 'INVALID_JSON'); }
}

const pageQuery = z.strictObject({
  prefix: z.string().default(''),
  sort: z.enum(['name', '-name', 'id']).default('id'),
  limit: z.string().regex(/^[1-9]\d?$/).default('20').transform(Number),
  offset: z.string().regex(/^\d{1,6}$/).default('0').transform(Number),
});

async function page(repository, params) {
  const query = pageQuery.safeParse(Object.fromEntries(params));
  if (!query.success) fail(400, 'INVALID_PAGE');
  const { prefix, sort, limit, offset } = query.data;
  const rows = (await repository.findAll()).filter(row => row.user_name.startsWith(prefix));
  const compare = (a, b) => a === b ? 0 : a < b ? -1 : 1;
  rows.sort((a, b) => {
    const byName = sort === 'id' ? 0 : compare(a.user_name, b.user_name);
    return (sort === '-name' ? -byName : byName) || compare(a.id, b.id);
  });
  return [200, { total: rows.length, items: rows.slice(offset, offset + limit) }];
}

async function handle(req, actors) {
  const url = new URL(req.url, 'http://localhost');
  const actor = actors.get(req.headers['x-demo-actor']);
  if (!actor) fail(401, 'ACTOR_REQUIRED');
  if (req.method !== 'GET' && !actor.canWrite) fail(403, 'FORBIDDEN');
  if (url.pathname === '/transfers' && req.method === 'POST') return actor.ledger.move(await json(req));
  const balance = /^\/balances\/([a-z]+)$/.exec(url.pathname);
  if (balance && req.method === 'GET') return actor.ledger.balance(balance[1]);
  const { repository, provider } = actor.db;
  if (url.pathname === '/users' && req.method === 'GET') return page(repository, url.searchParams);
  if (url.pathname === '/users' && req.method === 'POST') {
    return [201, await repository.create(user.parse(await json(req)))];
  }
  const match = /^\/users\/([a-zA-Z0-9_-]{1,64})$/.exec(url.pathname);
  if (!match) fail(404, 'ROUTE_NOT_FOUND');
  const id = match[1];
  if (req.method === 'GET') return [200, await provider.fetchRawUser(id)];
  if (req.method === 'PATCH') {
    const updated = await repository.update(id, patch.parse(await json(req)));
    if (!updated) fail(404, 'USER_NOT_FOUND');
    return [200, updated];
  }
  if (req.method === 'DELETE') {
    if (!await repository.delete(id)) fail(404, 'USER_NOT_FOUND');
    return [204];
  }
  fail(405, 'METHOD_NOT_ALLOWED');
}

function errorResponse(error) {
  if (error instanceof z.ZodError) {
    const issue = error.issues[0];
    const path = ['$', ...issue.path].join('.');
    return [422, { code: 'INVALID_USER_RAW', diagnostic: { path, help: issue.message } }];
  }
  if (error.code === 'USER_NOT_FOUND') return [404, { code: error.code }];
  if (error.errcode === 1555 || error.errcode === 2067) return [409, { code: 'USER_CONFLICT' }];
  if (error.status && error.code) return [error.status, { code: error.code }];
  return [500, { code: 'INTERNAL_ERROR' }];
}

export async function startApi() {
  // Synthetic identities on a loopback fixture. Production APIs must authenticate the caller.
  const first = { db: createSqliteAdapter(), ledger: createLedger() };
  const second = { db: createSqliteAdapter(), ledger: createLedger() };
  const actors = new Map([
    ['editor', { ...first, canWrite: true }],
    ['viewer', { ...first, canWrite: false }],
    ['other', { ...second, canWrite: true }],
  ]);
  const server = createServer(async (req, res) => {
    const [status, body] = await handle(req, actors).catch(errorResponse);
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  });
  const close = async () => {
    const done = new Promise(resolve => server.close(resolve));
    server.closeAllConnections();
    await done;
    first.ledger.close();
    second.ledger.close();
    await Promise.all([first.db.disconnect(), second.db.disconnect()]);
  };
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    return { origin: 'http://127.0.0.1:' + server.address().port, close };
  } catch (error) {
    await close();
    throw error;
  }
}
