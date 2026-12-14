import { DatabaseSync } from 'node:sqlite';
import type { UserEntityRaw, UserRepository } from '@fae/core';
import { userAdapter } from '@fae/core/repository';

/** SQLite for local use. Node's synchronous driver blocks while queries run. */
export function createSqliteAdapter(filename = ':memory:') {
  const db = new DatabaseSync(filename);
  db.exec(`CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY NOT NULL, user_name TEXT NOT NULL, email_address TEXT NOT NULL UNIQUE
  )`);
  const fields = 'id, user_name, email_address';
  const lookup = db.prepare(`SELECT ${fields} FROM users WHERE id=?`);
  const list = db.prepare(`SELECT ${fields} FROM users ORDER BY id`);
  const insert = db.prepare(`INSERT INTO users (${fields}) VALUES (?,?,?)`);
  const update = db.prepare(`UPDATE users SET user_name=COALESCE(?,user_name),
    email_address=COALESCE(?,email_address) WHERE id=? RETURNING ${fields}`);
  const remove = db.prepare('DELETE FROM users WHERE id=?');
  const repository: UserRepository = {
    async findById(id) {
      const row = lookup.get(id);
      return row ? { ...row } as UserEntityRaw : null;
    },
    async findAll() {
      return list.all().map(row => ({ ...row } as UserEntityRaw));
    },
    async create(raw) {
      insert.run(raw.id, raw.user_name, raw.email_address);
      return raw;
    },
    async update(id, patch) {
      if (patch.user_name === undefined && patch.email_address === undefined) return repository.findById(id);
      const row = update.get(patch.user_name ?? null, patch.email_address ?? null, id);
      return row ? { ...row } as UserEntityRaw : null;
    },
    async delete(id) {
      return remove.run(id).changes === 1;
    },
    async disconnect() { db.close(); },
  };
  return userAdapter(repository);
}
