import { describe, expect, it } from 'vitest';
import { createEntityService, type EntityService } from '../entity-service.js';
import type { AsyncState } from '../types.js';

type State = AsyncState<string>;
type Id = string | null;
type Bridge = {
  select(id: Id): Promise<void> | void;
  read(): State;
  settle(update: () => void): Promise<void>;
  dispose(): void;
};

/** Observe an Entity Service through the framework's public binding. */
export function entityBridgeContract(
  name: string,
  mount: (service: EntityService<string>, observe: (id: Id, state: State) => void) => Bridge,
) {
  describe(name, () => {
    function setup() {
      const pending = new Map<string, {
        resolve: (value: string) => void;
        reject: (error: Error) => void;
        signal?: AbortSignal;
      }>();
      const service = createEntityService({
        provider: {
          fetchRaw: (id, signal) => new Promise<string>((resolve, reject) => {
            pending.set(id, { resolve, reject, signal });
          }),
        },
        toEntity: value => value,
      });
      const history: Array<[Id, State]> = [];
      const ui = mount(service, (id, state) => history.push([id, state]));
      return { ui, history, request: (id: string) => pending.get(id)! };
    }

    it('aborts superseded work and ignores a late response from the same id', async () => {
      const { ui, request } = setup();
      try {
        await ui.select('A');
        const stale = request('A');
        await ui.select('B');
        expect(stale.signal?.aborted).toBe(true);
        await ui.select('A');
        expect(request('B').signal?.aborted).toBe(true);
        await ui.settle(() => request('A').resolve('current'));
        await ui.settle(() => stale.resolve('stale'));
        expect(ui.read()).toEqual({ status: 'success', data: 'current', error: null });
      } finally {
        ui.dispose();
      }
    });

    it('aborts on clear and disposal, and starts fresh when reselecting', async () => {
      const { ui, request } = setup();
      try {
        await ui.select('A');
        const first = request('A');
        await ui.select(null);
        expect(first.signal?.aborted).toBe(true);
        expect(ui.read()).toEqual({ status: 'idle', data: null, error: null });
        await ui.select('A');
        expect(request('A').signal?.aborted).toBe(false);
        expect(ui.read()).toEqual({ status: 'loading', data: null, error: null });
      } finally {
        ui.dispose();
      }
      expect(request('A').signal?.aborted).toBe(true);
    });

    it('never exposes the previous result when switching or clearing ids', async () => {
      const { ui, history, request } = setup();
      try {
        await ui.select('A');
        await ui.settle(() => request('A').resolve('A'));
        expect(ui.read()).toEqual({ status: 'success', data: 'A', error: null });
        await ui.select('B');
        expect(history.find(([id]) => id === 'B')?.[1]).toEqual({
          status: 'loading', data: null, error: null,
        });
        expect(ui.read()).toEqual({ status: 'loading', data: null, error: null });
        await ui.settle(() => request('B').reject(new Error('offline')));
        expect(ui.read()).toMatchObject({ status: 'error', data: null, error: { message: 'offline' } });
        await ui.select(null);
        expect(ui.read()).toEqual({ status: 'idle', data: null, error: null });
        expect(history.filter(([id, state]) =>
          (state.data !== null && state.data !== id) || (!id && state.status !== 'idle')
        )).toEqual([]);
      } finally {
        ui.dispose();
      }
    });
  });
}
