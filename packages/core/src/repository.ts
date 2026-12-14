import type { DataProvider, UserDataProvider, UserRepository } from './types.js';
import { createError } from './errors.js';

export function repositoryProvider<T>(
  entity: string,
  repository: { findById(id: string): Promise<T | null> },
): DataProvider<T> {
  const prefix = entity.toUpperCase();
  return {
    async fetchRaw(id, signal) {
      signal?.throwIfAborted();
      let raw: T | null;
      try {
        raw = await repository.findById(id);
      } catch (cause) {
        throw createError(`${prefix}_READ_FAILED`, `Could not load ${entity}`, cause);
      }
      signal?.throwIfAborted();
      if (raw === null) throw createError(`${prefix}_NOT_FOUND`, `${entity} "${id}" not found`);
      return raw;
    },
  };
}

/** Expose the same repository connection for reads, writes and shutdown. */
export function userAdapter(repository: UserRepository) {
  const provider: UserDataProvider = { fetchRawUser: repositoryProvider('User', repository).fetchRaw };
  return { repository, provider, disconnect: () => repository.disconnect() };
}
