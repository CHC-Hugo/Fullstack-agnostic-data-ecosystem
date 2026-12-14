import { MongoClient } from 'mongodb';
import type { DocumentStore } from '@faehq/core/repository';
import type { MongodbAdapterConfig } from './types.js';

export function createMongodbDocumentStore(config: MongodbAdapterConfig, kind = 'order'): DocumentStore {
  const client = new MongoClient(config.uri);
  const docs = client.db(config.database).collection<{
    _id: { kind: string; id: string }; payload: object;
  }>(config.collection ?? 'fae_documents');
  return {
    async get(id) {
      return (await docs.findOne({ _id: { kind, id } }))?.payload ?? null;
    },
    async getMany(ids) {
      const rows = await docs.find({ _id: { $in: ids.map(id => ({ kind, id })) } }).toArray();
      return rows.map(row => row.payload);
    },
    async list() {
      const rows = await docs.find({ '_id.kind': kind }).sort({ '_id.id': 1 }).toArray();
      return rows.map(row => row.payload);
    },
    async insert(id, payload) { await docs.insertOne({ _id: { kind, id }, payload }); },
    async replace(id, payload) {
      const result = await docs.updateOne({ _id: { kind, id } }, { $set: { payload } });
      return result.matchedCount === 1;
    },
    async delete(id) { return (await docs.deleteOne({ _id: { kind, id } })).deletedCount === 1; },
    async disconnect() { await client.close(); },
  };
}
