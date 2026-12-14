import { startApi } from './app.mjs';

const api = await startApi();
console.log('Listening on', api.origin);
process.once('SIGINT', api.close);
process.once('SIGTERM', api.close);
