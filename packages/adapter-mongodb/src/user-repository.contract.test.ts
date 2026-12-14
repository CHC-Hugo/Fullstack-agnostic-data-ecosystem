import { randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { afterAll, describe, expect, it } from 'vitest';
import { createUserEntityService } from '@faehq/core';
import { describeUserRepositoryContract } from '../../core/src/testing/user-repository-contract.js';
import { createMongodbAdapter, createMongodbUserRepository } from './index.js';
import { createFakeMongodbResources } from './testing/fake-resources.js';

const config = {
  uri: 'mongodb://localhost:27017',
  database: 'fae',
  collection: 'users',
} as const;

describeUserRepositoryContract('mongodb adapter + fake resources', () =>
  createMongodbUserRepository(config, {
    resources: createFakeMongodbResources() as never,
  }),
);

const uri = process.env.FAE_TEST_MONGO_URL;

describe.skipIf(!uri)('MongoDB', () => {
  const database = 'fae_test_' + randomUUID().replaceAll('-', '');
  // A fresh collection per repository keeps each contract case isolated.
  const fresh = () => ({ uri: uri!, database, collection: 'users_' + randomUUID().replaceAll('-', '') });

  afterAll(async () => {
    const admin = new MongoClient(uri!);
    try { await admin.db(database).dropDatabase(); } finally { await admin.close(); }
  });

  describeUserRepositoryContract('MongoDB', () => createMongodbUserRepository(fresh()));

  it('reads saved users via the Entity Service', async () => {
    const { provider, repository, disconnect } = createMongodbAdapter(fresh());
    try {
      const users = createUserEntityService({ provider });
      await expect(users.fetch('1')).rejects.toMatchObject({ code: 'USER_NOT_FOUND' });
      await repository.create({ id: '1', user_name: 'Ada', email_address: 'ada@example.com' });
      expect(await users.fetch('1')).toEqual({ id: '1', name: 'Ada', email: 'ada@example.com' });
    } finally {
      await disconnect();
    }
  });
});
