import { checkProvider } from './check-http-provider.mjs';

const port = Number(process.argv[2]);
const apiPort = Number(process.argv[3]);
const endpoints = ['fastapi', 'django', 'flask'].map(name => [name, port]);
if (apiPort) endpoints.push(['minimal', apiPort], ['controllers', apiPort]);

for (const [framework, serverPort] of endpoints) {
  const base = `http://127.0.0.1:${serverPort}/${framework}`;
  const result = await checkProvider(base);
  console.log('PASS', framework, result.scenario, result.steps, 'steps');
}
