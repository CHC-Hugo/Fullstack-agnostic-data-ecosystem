import type { AsyncState } from '@faehq/core';

export function idleState<T>(): AsyncState<T> {
  return { status: 'idle', data: null, error: null };
}
