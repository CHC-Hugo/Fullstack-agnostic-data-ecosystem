import { Client } from 'pg';
import { describe, afterEach, it, expect } from 'vitest';
import { createUserEntityService } from '@faehq/core';
import { describeUserRepositoryContract } from '../../core/src/testing/user-repository-contract.js';
import { createPostgresAdapter } from './index.js';

describe.skipIf(!process.env.FAE_TEST_POSTGRES_URL)('PostgreSQL', () => {
  let client: Client;
  async function open() {
    client = new Client({ connectionString: process.env.FAE_TEST_POSTGRES_URL });
    await client.connect();
    await client.query('CREATE TEMP TABLE users (id text PRIMARY KEY, user_name text NOT NULL, email_address text NOT NULL UNIQUE)');
    return createPostgresAdapter(client);
  }
  afterEach(async () => { await client?.end(); });
  describeUserRepositoryContract('PostgreSQL', async () => (await open()).repository);
  it('reads saved users via the Entity Service', async () => {
    const { provider, repository } = await open();
    const users = createUserEntityService({ provider });
    await expect(users.fetch('1')).rejects.toMatchObject({ code: 'USER_NOT_FOUND' });
    await repository.create({ id: '1', user_name: 'Ada', email_address: 'ada@example.com' });
    expect(await users.fetch('1')).toEqual({ id: '1', name: 'Ada', email: 'ada@example.com' });
  });
});
