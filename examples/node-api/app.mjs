import { createServer } from 'node:http';
import { once } from 'node:events';
import { z } from 'zod';
import { createSqliteAdapter } from '@fae/adapter-sqlite';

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

async function handle(req, db) {
  const url = new URL(req.url, 'http://localhost');
  const { repository, provider } = db;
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
  const db = createSqliteAdapter();
  const server = createServer(async (req, res) => {
    const [status, body] = await handle(req, db).catch(errorResponse);
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  });
  const close = async () => {
    const done = new Promise(resolve => server.close(resolve));
    server.closeAllConnections();
    await done;
    await db.disconnect();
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
