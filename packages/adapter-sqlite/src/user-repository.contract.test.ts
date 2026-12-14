import { expect, it } from 'vitest';
import { createUserEntityService } from '@fae/core';
import { describeUserRepositoryContract } from '../../core/src/testing/user-repository-contract.js';
import { createSqliteAdapter } from './index.js';

describeUserRepositoryContract('SQLite', () => createSqliteAdapter().repository);

it('reads a saved User and reports deletion via Entity Service', async () => {
  const { provider, repository, disconnect } = createSqliteAdapter();
  try {
    const users = createUserEntityService({ provider });
    await repository.create({ id: '1', user_name: 'Ada', email_address: 'ada@example.com' });
    expect(await users.fetch('1')).toEqual({ id: '1', name: 'Ada', email: 'ada@example.com' });
    await repository.delete('1');
    await expect(users.fetch('1')).rejects.toMatchObject({ code: 'USER_NOT_FOUND' });
  } finally {
    await disconnect();
  }
});
