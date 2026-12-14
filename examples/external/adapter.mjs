import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createClient } from './app.mjs';

// The application owns this configuration. No SDK or verification runtime is imported.
const mapping = process.env.EXAMPLE_MAPPING
  ? JSON.parse(await readFile(process.env.EXAMPLE_MAPPING, 'utf8')) : [];

const server = createServer((req, res) => {
  const id = req.url.slice(1);
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ id, email_address: id.toLowerCase() + '@example.com' }));
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const client = createClient(async id => {
  const url = 'http://127.0.0.1:' + server.address().port + '/' + encodeURIComponent(id);
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error('Request failed');
  const user = await response.json();
  for (const rule of mapping) {
    if (rule.parent.join('.') !== 'data' || rule.from !== 'email_address' || rule.to !== 'email') {
      throw new Error('Unsupported User mapping');
    }
    if (Object.hasOwn(user, rule.from) && !Object.hasOwn(user, rule.to)) {
      user[rule.to] = user[rule.from];
      delete user[rule.from];
    }
  }
  return user;
});

export async function perform(action, input) {
  if (!['select', 'settle', 'clear'].includes(action)) throw new Error('Unknown action ' + action);
  await client[action](input);
  return client.snapshot();
}

export function dispose() {
  server.close();
  server.closeAllConnections();
}
