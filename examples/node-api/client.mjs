import { createHttpUserProvider } from '@faehq/http';
import { createUserEntityService } from '@faehq/core';

export function connect(origin) {
  return {
    async perform(action, input) {
      const headers = { 'x-demo-actor': input.actor ?? 'editor' };
      if (action === 'select') {
        const service = createUserEntityService({
          provider: createHttpUserProvider({ collection: origin + '/users', headers }),
        });
        try { return { status: 'success', data: await service.fetch(input.id) }; }
        catch (error) { return { status: 'error', code: error.code }; }
      }
      if (action !== 'request') throw new Error('Unknown action ' + action);
      const url = new URL(input.path, origin);
      if (url.origin !== origin) throw new Error('Expected a same-origin path');
      const response = await fetch(url, {
        method: input.method ?? 'GET', headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify(input.body), signal: AbortSignal.timeout(5000), redirect: 'error',
      });
      return { status: response.status, data: response.status === 204 ? null : await response.json() };
    },
  };
}
