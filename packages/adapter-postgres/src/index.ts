import { Pool, type Client, type PoolConfig } from 'pg';
import type { UserEntityRaw, UserRepository } from '@faehq/core';
import { userAdapter, type DocumentStore } from '@faehq/core/repository';

export function createPostgresDocumentStore(config: PoolConfig | Client = {}, kind = 'order'): DocumentStore {
  const db = 'query' in config ? config : new Pool(config);
  return {
    async get(id) {
      const result = await db.query('SELECT payload FROM fae_documents WHERE kind=$1 AND id=$2', [kind, id]);
      return result.rows[0]?.payload ?? null;
    },
    async getMany(ids) {
      const result = await db.query('SELECT payload FROM fae_documents WHERE kind=$1 AND id=ANY($2::text[])', [kind, ids]);
      return result.rows.map(row => row.payload);
    },
    async list() {
      const result = await db.query('SELECT payload FROM fae_documents WHERE kind=$1 ORDER BY id', [kind]);
      return result.rows.map(row => row.payload);
    },
    async insert(id, value) {
      await db.query('INSERT INTO fae_documents (kind,id,payload) VALUES ($1,$2,$3)', [kind, id, value]);
    },
    async replace(id, value) {
      const result = await db.query('UPDATE fae_documents SET payload=$3 WHERE kind=$1 AND id=$2', [kind, id, value]);
      return result.rowCount === 1;
    },
    async delete(id) {
      return (await db.query('DELETE FROM fae_documents WHERE kind=$1 AND id=$2', [kind, id])).rowCount === 1;
    },
    async disconnect() { await db.end(); },
  };
}

/** Uses a dedicated pool or takes ownership of an already connected client. */
export function createPostgresAdapter(config: PoolConfig | Client = {}) {
  const db = 'query' in config ? config : new Pool(config);
  const fields = 'id, user_name, email_address';
  const repository: UserRepository = {
    async findById(id) {
      const result = await db.query<UserEntityRaw>(`SELECT ${fields} FROM users WHERE id=$1`, [id]);
      return result.rows[0] ?? null;
    },
    async findAll() {
      return (await db.query<UserEntityRaw>(`SELECT ${fields} FROM users ORDER BY id`)).rows;
    },
    async create(raw) {
      const result = await db.query<UserEntityRaw>(
        `INSERT INTO users (${fields}) VALUES ($1,$2,$3) RETURNING ${fields}`,
        [raw.id, raw.user_name, raw.email_address],
      );
      return result.rows[0];
    },
    async update(id, patch) {
      if (patch.user_name === undefined && patch.email_address === undefined) return repository.findById(id);
      const result = await db.query<UserEntityRaw>(
        `UPDATE users SET user_name=COALESCE($2,user_name), email_address=COALESCE($3,email_address)
         WHERE id=$1 RETURNING ${fields}`,
        [id, patch.user_name, patch.email_address],
      );
      return result.rows[0] ?? null;
    },
    async delete(id) {
      return (await db.query('DELETE FROM users WHERE id=$1', [id])).rowCount === 1;
    },
    async disconnect() { await db.end(); },
  };
  return userAdapter(repository);
}
