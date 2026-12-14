import { useEffect, useMemo, useState } from 'react';
import type { AsyncState, EntityService } from '@faehq/core';

function idleState<T>(): AsyncState<T> {
  return { status: 'idle', data: null, error: null };
}

function loadingState<T>(): AsyncState<T> {
  return { status: 'loading', data: null, error: null };
}

/**
 * Generic React bridge — subscribes to any {@link EntityService} and maps to React state.
 *
 * @param id - Entity id; pass `null` or `undefined` to reset to `idle`.
 */
export function useFaeEntity<T>(
  service: EntityService<T>,
  id: string | null | undefined,
): AsyncState<T> {
  // Each selection has its own identity, including A -> idle -> A.
  const request = useMemo(() => ({
    service, id, initial: id ? loadingState<T>() : idleState<T>(),
  }), [service, id]);
  const [snapshot, setSnapshot] = useState<{ request: typeof request; state: AsyncState<T> }>();

  useEffect(() => {
    if (!request.id) {
      setSnapshot(undefined);
      return;
    }
    return request.service.subscribe(request.id, state => setSnapshot({ request, state }));
  }, [request]);

  return snapshot?.request === request ? snapshot.state : request.initial;
}
