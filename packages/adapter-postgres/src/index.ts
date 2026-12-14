import { Pool, type Client, type PoolConfig } from 'pg';
import type { UserEntityRaw, UserRepository } from '@fae/core';
import { userAdapter } from '@fae/core/repository';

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
