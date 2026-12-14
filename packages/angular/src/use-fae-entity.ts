import { computed, effect, signal, untracked, type Signal } from '@angular/core';
import type { AsyncState, EntityService } from '@faehq/core';
import { idleState, loadingState } from './async-state.js';

export type FaeEntityIdSource = string | null | undefined | Signal<string | null | undefined>;

function resolveId(id: FaeEntityIdSource): string | null | undefined {
  return typeof id === 'function' ? id() : id;
}

/**
 * Generic Angular bridge — subscribes to any {@link EntityService} and exposes a Signal.
 *
 * Must be called in an injection context (constructor, field initializer, `runInInjectionContext`).
 *
 * @param id - Entity id or a Signal of id; `null` / `undefined` resets to `idle`.
 */
export function useFaeEntity<T>(
  service: EntityService<T>,
  id: FaeEntityIdSource,
): Signal<AsyncState<T>> {
  // Read the current selection synchronously, even before its effect runs.
  const request = computed(() => {
    const key = resolveId(id);
    return { key, state: signal<AsyncState<T>>(key ? loadingState<T>() : idleState<T>()) };
  });

  effect((onCleanup) => {
    const { key, state } = request();
    if (!key) return;
    // Only the selection drives this effect. Provider reads must not retrigger it.
    onCleanup(untracked(() => service.subscribe(key, next => state.set(next))));
  });

  return computed(() => request().state());
}
