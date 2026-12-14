import { notifySubscriber, createEntityService, type EntityService, type SubscriptionOptions } from './entity-service.js';
import { createError } from './errors.js';
import type { AsyncState, DataSubscriber, Unsubscribe } from './types.js';

interface Flight<T> {
  controller: AbortController;
  result: Promise<T>;
  readers: number;
}

/** Share only pending reads. Scope each instance to one provider and authorization context. */
export function withSharedRequests<T>(service: EntityService<T>, options: SubscriptionOptions = {}): EntityService<T> {
  const pending = new Map<string, Flight<T>>();
  function start(id: string) {
    const controller = new AbortController();
    const flight = { controller, result: service.fetch(id, controller.signal), readers: 0 };
    pending.set(id, flight);
    const remove = () => {
      if (pending.get(id) === flight) pending.delete(id);
    };
    void flight.result.then(remove, remove);
    return flight;
  }

  function fetchRaw(id: string, signal?: AbortSignal) {
    const flight = pending.get(id) ?? start(id);
    flight.readers++;
    if (!signal) return flight.result;
    return new Promise<T>((resolve, reject) => {
      const leave = () => {
        if (--flight.readers === 0 && pending.get(id) === flight) {
          pending.delete(id);
          flight.controller.abort();
        }
        reject(createError('ABORTED', 'Request aborted'));
      };
      signal.addEventListener('abort', leave, { once: true });
      if (signal.aborted) leave();
      void flight.result.then(
        value => { signal.removeEventListener('abort', leave); resolve(value); },
        error => { signal.removeEventListener('abort', leave); reject(error); },
      );
    });
  }

  return createEntityService<T, T>({ ...options, provider: { fetchRaw }, toEntity: value => value });
}

/** Optional framework-neutral selection. Its owner is responsible for disposal. */
export function createEntityController<T>(service: EntityService<T>, options: SubscriptionOptions = {}) {
  const idle: AsyncState<T> = { status: 'idle', data: null, error: null };
  let state = idle;
  const subscribers = new Set<DataSubscriber<T>>();
  let release: Unsubscribe | undefined;
  let generation = 0;
  let disposed = false;

  function publish(next: AsyncState<T>, token: number) {
    if (token !== generation) return;
    state = next;
    for (const subscriber of [...subscribers]) {
      if (generation !== token) break;
      if (subscribers.has(subscriber)) notifySubscriber(subscriber, state, options.onSubscriberError);
    }
  }

  return {
    getSnapshot: () => state,
    subscribe(subscriber: DataSubscriber<T>): Unsubscribe {
      if (disposed) throw new Error('Selection disposed');
      subscribers.add(subscriber);
      notifySubscriber(subscriber, state, options.onSubscriberError);
      return () => subscribers.delete(subscriber);
    },
    select(id: string | null | undefined) {
      if (disposed) throw new Error('Selection disposed');
      const token = ++generation;
      release?.();
      release = undefined;
      if (!id) return publish(idle, token);
      const stop = service.subscribe(id, next => publish(next, token));
      // A loading callback can itself change selection.
      if (token === generation) release = stop;
      else stop();
    },
    dispose() {
      disposed = true;
      generation++;
      release?.();
      release = undefined;
      subscribers.clear();
      state = idle;
    },
  };
}
