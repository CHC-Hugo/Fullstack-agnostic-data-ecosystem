import { createEntityService, type EntityService, type SubscriptionOptions } from './entity-service.js';
import { createError } from './errors.js';
import type { UserDataProvider, UserEntity, UserEntityRaw } from './types.js';
import { toUserEntity } from './utils/transform.js';
import { parseRawUser } from './user-contract.js';

/** 模擬後端回傳的 in-memory 資料（snake_case） */
const MOCK_USERS: Record<string, UserEntityRaw> = {
  '1': {
    id: '1',
    user_name: 'Alice Chen',
    email_address: 'alice@example.com',
  },
  '2': {
    id: '2',
    user_name: 'Bob Lin',
    email_address: 'bob@example.com',
  },
};

function createDefaultUserProvider(): UserDataProvider {
  return {
    async fetchRawUser(id, signal): Promise<UserEntityRaw> {
      await delay(120, signal);
      const raw = MOCK_USERS[id];
      if (!raw) {
        throw createError('USER_NOT_FOUND', `User "${id}" not found`);
      }
      return raw;
    },
  };
}

export interface CreateUserEntityServiceOptions extends SubscriptionOptions {
  provider?: UserDataProvider;
}

/** Create a User {@link EntityService} — first official example Entity. */
export function createUserEntityService(
  options: CreateUserEntityServiceOptions = {},
): EntityService<UserEntity> {
  const provider = options.provider ?? createDefaultUserProvider();

  return createEntityService({
    onSubscriberError: options.onSubscriberError,
    toEntity(raw) {
      return toUserEntity(parseRawUser(raw));
    },
    provider: {
      fetchRaw: (id, signal) => provider.fetchRawUser(id, signal),
    },
  });
}

export const defaultUserEntityService = createUserEntityService();

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      reject(signal?.reason);
    }
    signal?.addEventListener('abort', abort, { once: true });
  });
}
