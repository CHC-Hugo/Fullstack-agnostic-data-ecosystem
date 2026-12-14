import { startApi } from './app.mjs';
import { connect } from './client.mjs';

const api = await startApi();
export const { perform } = connect(api.origin);
export const dispose = api.close;
