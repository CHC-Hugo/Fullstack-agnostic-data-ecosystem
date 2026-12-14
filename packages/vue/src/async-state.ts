import type { AsyncState } from '@fae/core';

export function idleState<T>(): AsyncState<T> {
  return { status: 'idle', data: null, error: null };
}
