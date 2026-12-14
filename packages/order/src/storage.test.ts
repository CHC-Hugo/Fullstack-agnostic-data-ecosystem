import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { MongoClient } from 'mongodb';
import { expect, it } from 'vitest';
import { createPostgresDocumentStore } from '@fae/adapter-postgres';
import { createMysqlDocumentStore } from '@fae/adapter-mysql';
import { createMongodbDocumentStore } from '@fae/adapter-mongodb';
import type { DocumentStore } from '@fae/core/repository';
import { createOrderAdapter } from './index.js';

async function verify(store: DocumentStore) {
  const { repository, service, disconnect } = createOrderAdapter(store);
  const order = { id: randomUUID(), items: [{ sku: '茶', cents: 1245 }] };
  try {
    await repository.create(order);
    expect(await service.fetch(order.id)).toEqual({ ...order, shipped: false, totalCents: 1245 });
    await repository.replace({ ...order, shipped: true });
    expect(await service.fetch(order.id)).toMatchObject({ shipped: true });
    await repository.delete(order.id);
    await expect(service.fetch(order.id)).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
  } finally {
    await disconnect();
  }
}

const { FAE_TEST_POSTGRES_URL, FAE_TEST_MYSQL_URL, FAE_TEST_MONGO_URL } = process.env;

it.runIf(FAE_TEST_POSTGRES_URL)('PostgreSQL Order Entity Service', async () => {
  const db = new Client({ connectionString: FAE_TEST_POSTGRES_URL });
  await db.connect();
  await db.query('CREATE TEMP TABLE fae_documents (kind text, id text, payload jsonb, PRIMARY KEY(kind,id))');
  await verify(createPostgresDocumentStore(db));
});

it.runIf(FAE_TEST_MYSQL_URL)('MySQL Order Entity Service', async () => {
  const url = new URL(FAE_TEST_MYSQL_URL!);
  await verify(createMysqlDocumentStore({
    host: url.hostname, port: Number(url.port || 3306), user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password), database: url.pathname.slice(1),
  }, randomUUID()));
});

it.runIf(FAE_TEST_MONGO_URL)('MongoDB Order Entity Service', async () => {
  const uri = FAE_TEST_MONGO_URL!;
  const database = 'fae_test_' + randomUUID().replaceAll('-', '');
  const admin = new MongoClient(uri);
  try {
    await verify(createMongodbDocumentStore({ uri, database }));
  } finally {
    try { await admin.db(database).dropDatabase(); } finally { await admin.close(); }
  }
});
