import type { DataProvider, UserDataProvider, UserEntityRaw } from '@faehq/core';

export interface HttpOptions {
  /** Collection URL without an id, query or fragment. */
  collection: string;
  headers?: HeadersInit;
  credentials?: RequestCredentials;
  timeoutMs?: number;
  fetch?: typeof globalThis.fetch;
}

function httpError(status: number, body: unknown) {
  const data = body as { code?: unknown; diagnostic?: Record<string, unknown> } | null;
  const code = typeof data?.code === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(data.code)
    ? data.code : 'HTTP_' + status;
  const details: Record<string, string> = {};
  const diagnosticCode = data?.diagnostic?.code;
  if (typeof diagnosticCode === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(diagnosticCode)) {
    details.diagnosticCode = diagnosticCode;
  }
  for (const key of ['path', 'expected', 'actual', 'help']) {
    const value = data?.diagnostic?.[key];
    if (typeof value === 'string') details[key] = value.slice(0, 512);
  }
  return { status, code, message: 'HTTP ' + status, ...details };
}

export function createHttpProvider(options: HttpOptions): DataProvider<unknown> {
  const { headers, credentials, collection, fetch: request = globalThis.fetch } = options;
  const timeoutMs = options.timeoutMs ?? 15_000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
    throw new RangeError('Expected a positive 32-bit timeout in milliseconds');
  }
  if (!collection || /[?#]/.test(collection)) throw new TypeError('Expected a collection URL without query or fragment');
  const base = collection.replace(/\/+$/, '');
  return {
    async fetchRaw(id, signal) {
      if (!id || id === '.' || id === '..') throw { code: 'HTTP_INVALID_ID', message: 'Expected a non-dot id' };
      const deadline = AbortSignal.timeout(timeoutMs);
      const combined = signal ? AbortSignal.any([signal, deadline]) : deadline;
      let response: Response;
      let body: string;
      try {
        response = await request(base + '/' + encodeURIComponent(id), {
          headers, credentials, signal: combined, redirect: 'error',
        });
        body = await response.text();
      } catch {
        if (signal?.aborted) throw { code: 'ABORTED', message: 'Request aborted' };
        if (deadline.aborted) throw { code: 'HTTP_TIMEOUT', message: 'HTTP request timed out' };
        throw { code: 'HTTP_NETWORK', message: 'HTTP transport failed' };
      }
      let data: unknown;
      try {
        data = JSON.parse(body);
      } catch {
        if (response.ok) throw { code: 'HTTP_INVALID_JSON', message: 'Expected a JSON response' };
      }
      if (!response.ok) throw httpError(response.status, data);
      return data;
    },
  };
}

/** Use with createUserEntityService, which validates the raw response before mapping. */
export function createHttpUserProvider(options: HttpOptions): UserDataProvider {
  const provider = createHttpProvider(options);
  return { fetchRawUser: (id, signal) => provider.fetchRaw(id, signal) as Promise<UserEntityRaw> };
}
