import type { DataProvider, UserDataProvider, UserRepository } from './types.js';
import { createError } from './errors.js';

/** Storage boundary for JSON-backed entities. Each store is scoped to one kind. */
export interface DocumentStore {
  get(id: string): Promise<unknown | null>;
  getMany?(ids: string[]): Promise<unknown[]>;
  list(): Promise<unknown[]>;
  insert(id: string, value: object): Promise<void>;
  replace(id: string, value: object): Promise<boolean>;
  delete(id: string): Promise<boolean>;
  disconnect(): Promise<void>;
}

export function documentRepository<T extends { id: string }>(
  store: DocumentStore, parse: (input: unknown) => T,
) {
  return {
    async findById(id: string) {
      const result = await store.get(id);
      return result === null ? null : parse(result);
    },
    async findAll() { return (await store.list()).map(parse); },
    async create(input: T) {
      const raw = parse(input);
      await store.insert(raw.id, raw);
      return raw;
    },
    async replace(input: T) {
      const raw = parse(input);
      return await store.replace(raw.id, raw) ? raw : null;
    },
    delete: (id: string) => store.delete(id),
    disconnect: () => store.disconnect(),
  };
}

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
