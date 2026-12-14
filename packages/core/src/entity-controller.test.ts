import { expect, it } from 'vitest';
import { createEntityService } from './entity-service.js';
import { createEntityController, withSharedRequests } from './controller.js';

function controlled() {
  const calls: Array<{ id: string; signal?: AbortSignal; resolve: (data: string) => void }> = [];
  const base = createEntityService({
    provider: {
      fetchRaw: (id: string, signal?: AbortSignal) =>
        new Promise<string>(resolve => calls.push({ id, signal, resolve })),
    },
    toEntity: value => value,
  });
  return { calls, service: withSharedRequests(base) };
}

it('shares outstanding reads only, preserving independent cancellation and fresh results', async () => {
  const { service, calls } = controlled();
  const a = new AbortController();
  const first = service.fetch('1', a.signal);
  const second = service.fetch('1');
  expect(calls).toHaveLength(1);
  a.abort();
  await expect(first).rejects.toMatchObject({ code: 'ABORTED' });
  expect(calls[0].signal?.aborted).toBe(false);
  calls[0].resolve('one');
  expect(await second).toBe('one');
  const fresh = service.fetch('1');
  calls[1].resolve('new');
  expect(await fresh).toBe('new');
});

it('aborts when the last observer leaves and isolates the next read', async () => {
  const { service, calls } = controlled();
  const a = service.subscribe('1', () => {});
  const b = service.subscribe('1', () => {});
  a();
  expect(calls[0].signal?.aborted).toBe(false);
  b();
  expect(calls[0].signal?.aborted).toBe(true);
  const result = service.fetch('1');
  calls[0].resolve('late');
  calls[1].resolve('new');
  expect(await result).toBe('new');
});

it('selects a single Entity through loading, success and reset', async () => {
  const { service, calls } = controlled();
  const selection = createEntityController(service);
  const states: string[] = [];
  const done = new Promise<void>(resolve => {
    selection.subscribe(state => {
      states.push(state.status);
      if (state.status === 'success') resolve();
    });
  });
  selection.select('1');
  selection.select('2');
  expect(calls[0].signal?.aborted).toBe(true);
  calls[1].resolve('two');
  await done;
  expect(selection.getSnapshot().data).toBe('two');
  selection.select(null);
  expect(states).toEqual(['idle','loading','loading','success','idle']);
  selection.select('3');
  selection.dispose();
  expect(calls[2].signal?.aborted).toBe(true);
});
