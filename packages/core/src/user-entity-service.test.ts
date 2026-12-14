import { once } from 'node:events';
import { createServer } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createUserEntityService } from './user-service.js';
import type { AsyncState, UserEntity, UserEntityRaw } from './types.js';

describe('User Entity Service with untrusted API responses', () => {
  it('closes an in-flight HTTP request when the provider forwards the signal', async () => {
    const server = createServer();
    const deadline = AbortSignal.timeout(4000);
    server.listen(0, '127.0.0.1');
    try {
      await once(server, 'listening', { signal: deadline });
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Expected TCP address');
      const users = createUserEntityService({
        provider: {
          async fetchRawUser(id, signal) {
            const response = await fetch(`http://127.0.0.1:${address.port}/${id}`, { signal });
            return response.json();
          },
        },
      });
      const received = once(server, 'request', { signal: deadline });
      const seen: string[] = [];
      const stop = users.subscribe('1', state => seen.push(state.status));
      const [, response] = await received;
      const closed = once(response, 'close', { signal: deadline });
      stop();
      await closed;
      expect(response.writableEnded).toBe(false);
      expect(seen).toEqual(['loading']);
    } finally {
      server.close();
      server.closeAllConnections();
    }
  });

  it('aborts only the unsubscribed request, even for the same User id', async () => {
    const signals: Array<AbortSignal | undefined> = [];
    const users = createUserEntityService({
      provider: {
        async fetchRawUser(id, signal) {
          signals.push(signal);
          return { id, user_name: 'Alice', email_address: 'alice@example.com' };
        },
      },
    });
    const seen: string[] = [];
    const stop = users.subscribe('1', state => seen.push(state.status));
    const other = new Promise<string>(resolve => {
      users.subscribe('1', state => {
        if (state.status !== 'loading') resolve(state.status);
      });
    });
    stop();
    stop();
    expect(signals.map(signal => signal?.aborted)).toEqual([true, false]);
    expect(await other).toBe('success');
    expect(seen).toEqual(['loading']);
  });

  function fromApi(payload: unknown) {
    return createUserEntityService({
      provider: { fetchRawUser: async () => payload as UserEntityRaw },
    });
  }

  it.each([[null], [[]], ['unexpected']])('rejects a non-object response %j', async (raw) => {
    await expect(fromApi(raw).fetch('1')).rejects.toMatchObject({
      code: 'INVALID_USER_RAW', message: 'UserEntityRaw must be an object',
    });
  });

  it('reports a renamed field instead of emitting a partial User', async () => {
    const users = fromApi({ id: '1', user_name: 'Alice', email: 'alice@example.com' });
    const states: AsyncState<UserEntity>[] = [];
    await new Promise<void>((resolve) => {
      users.subscribe('1', (state) => {
        states.push(state);
        if (state.status === 'success' || state.status === 'error') resolve();
      });
    });
    expect(states).toMatchObject([
      { status: 'loading' },
      { status: 'error', data: null, error: {
        code: 'INVALID_USER_RAW', message: expect.stringContaining('email_address'),
        path: '$.email_address', expected: 'string', actual: 'missing',
        help: expect.stringContaining('email_address'),
      } },
    ]);
  });
});

describe('createUserEntityService (Mock Provider)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('fetch returns Entity for a known mock User id', async () => {
    const users = createUserEntityService();

    const user = await users.fetch('1');

    expect(user).toEqual({
      id: '1',
      name: 'Alice Chen',
      email: 'alice@example.com',
    });
    expect(user).not.toHaveProperty('user_name');
    expect(user).not.toHaveProperty('email_address');
  });

  it('fetch rejects with normalized error when User is missing', async () => {
    const users = createUserEntityService();

    await expect(users.fetch('missing-id')).rejects.toMatchObject({
      code: 'USER_NOT_FOUND',
      message: 'User "missing-id" not found',
    });
  });

  it('subscribe emits loading then success with Entity', async () => {
    const users = createUserEntityService();
    const states: Array<{ status: string; data: unknown; error: unknown }> = [];

    await new Promise<void>((resolve) => {
      users.subscribe('1', (state) => {
        states.push(state);
        if (state.status === 'success' || state.status === 'error') resolve();
      });
    });

    expect(states.map((s) => s.status)).toEqual(['loading', 'success']);
    expect(states[0]).toEqual({ status: 'loading', data: null, error: null });
    expect(states[1]?.data).toEqual({
      id: '1',
      name: 'Alice Chen',
      email: 'alice@example.com',
    });
    expect(states[1]?.data).not.toHaveProperty('user_name');
  });

  it('subscribe emits loading then normalized error when User is missing', async () => {
    const users = createUserEntityService();
    const states: Array<{ status: string; data: unknown; error: unknown }> = [];

    await new Promise<void>((resolve) => {
      users.subscribe('missing-id', (state) => {
        states.push(state);
        if (state.status === 'success' || state.status === 'error') resolve();
      });
    });

    expect(states.map((s) => s.status)).toEqual(['loading', 'error']);
    expect(states[1]?.data).toBeNull();
    expect(states[1]?.error).toMatchObject({
      code: 'USER_NOT_FOUND',
      message: 'User "missing-id" not found',
    });
  });

  it('subscribe cancellation stops further emissions after loading', async () => {
    vi.useFakeTimers();
    const users = createUserEntityService();
    const states: Array<{ status: string }> = [];

    const unsubscribe = users.subscribe('1', (state) => {
      states.push({ status: state.status });
    });
    unsubscribe();

    await vi.advanceTimersByTimeAsync(500);

    expect(states).toEqual([{ status: 'loading' }]);
  });
});
