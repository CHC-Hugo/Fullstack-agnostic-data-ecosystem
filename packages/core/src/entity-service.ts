import { createError, invalidField, normalizeError } from './errors.js';
export { invalidField } from './errors.js';
import type { AsyncState, DataProvider, DataSubscriber, Unsubscribe } from './types.js';

/** Framework-agnostic service for fetching and subscribing to a single entity type by id. */
export interface EntityService<T> {
  fetch(id: string, signal?: AbortSignal): Promise<T>;
  subscribe(id: string, subscriber: DataSubscriber<T>): Unsubscribe;
}

export interface SubscriptionOptions {
  /** Observer exceptions are distinct from provider failures. Defaults to console.error. */
  onSubscriberError?: (error: unknown) => void;
}

export function notifySubscriber<T>(
  subscriber: DataSubscriber<T>, state: AsyncState<T>, report = console.error as (error: unknown) => void,
) {
  try {
    const result: unknown = subscriber(state);
    if (result) void Promise.resolve(result).catch(report);
  } catch (error) {
    report(error);
  }
}

export interface CreateEntityServiceOptions<T, TRaw> extends SubscriptionOptions {
  contract?: never;
  toEntity: (raw: TRaw) => T;
  provider: DataProvider<TRaw>;
}

export interface ContractEntityServiceOptions<T, TRaw> extends SubscriptionOptions {
  contract: {
    safeParseAsync(input: unknown): Promise<
      | { success: true; data: TRaw }
      | { success: false; error: { issues: Array<{ path: PropertyKey[]; message: string; expected?: unknown }> } }
    >;
  };
  provider: DataProvider<unknown>;
  toEntity: (raw: TRaw) => T;
}

/**
 * Create a reusable entity service for any domain Entity.
 *
 * - **Promise API**: `fetch(id)` for one-off requests or SSR.
 * - **Subscribe API**: `subscribe(id, cb)` for Vue ref / React Hook / Angular Signal bridges.
 */
export function createEntityService<T, TRaw>(
  options: ContractEntityServiceOptions<T, TRaw>,
): EntityService<T>;
export function createEntityService<T, TRaw>(
  options: CreateEntityServiceOptions<T, TRaw>,
): EntityService<T>;
export function createEntityService<T, TRaw>(
  options: ContractEntityServiceOptions<T, TRaw> | CreateEntityServiceOptions<T, TRaw>,
): EntityService<T> {
  async function fetch(id: string, signal?: AbortSignal): Promise<T> {
    try {
      signal?.throwIfAborted();
      if (!options.contract) {
        const raw = await options.provider.fetchRaw(id, signal);
        signal?.throwIfAborted();
        return options.toEntity(raw);
      }
      const raw = await options.provider.fetchRaw(id, signal);
      signal?.throwIfAborted();
      const result = await options.contract.safeParseAsync(raw);
      signal?.throwIfAborted();
      if (!result.success) {
        const issue = result.error.issues[0] ?? { path: [], message: 'Contract rejected the response' };
        const path = issue.path.join('.') || '$';
        throw invalidField('INVALID_RAW_ENTITY', `${path}: ${issue.message}`, raw, issue.path,
          typeof issue.expected === 'string' ? issue.expected : undefined);
      }
      return options.toEntity(result.data);
    } catch (err) {
      if (signal?.aborted) throw createError('ABORTED', 'Request aborted');
      throw normalizeError(err);
    }
  }

  function subscribe(id: string, subscriber: DataSubscriber<T>): Unsubscribe {
    const controller = new AbortController();

    const emit = (state: AsyncState<T>) => {
      if (controller.signal.aborted) return;
      notifySubscriber(subscriber, state, options.onSubscriberError);
    };

    emit({ status: 'loading', data: null, error: null });

    void fetch(id, controller.signal).then(
      data => emit({ status: 'success', data, error: null }),
      err => emit({ status: 'error', data: null, error: normalizeError(err) }),
    );

    return () => controller.abort();
  }

  return { fetch, subscribe };
}
