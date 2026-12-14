import type { UserDataProvider, UserRepository } from './types.js';
import { createError } from './errors.js';

/** Expose the same repository connection for reads, writes and shutdown. */
export function userAdapter(repository: UserRepository) {
  const provider: UserDataProvider = {
    async fetchRawUser(id) {
      const raw = await repository.findById(id);
      if (!raw) throw createError('USER_NOT_FOUND', `User "${id}" not found`);
      return raw;
    },
  };
  return { repository, provider, disconnect: () => repository.disconnect() };
}
