import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import type { DocumentStore } from '@faehq/core/repository';

type Document = Record<string, unknown>;

/** A SQLite document store with ordered self-references in a transactional join table. */
export function createSqliteRelationStore(filename: string, kind: string, many: readonly string[]): DocumentStore {
  const keys = [...new Set(many)].sort();
  if (!keys.length || keys.some(key => !key || ['id', '__proto__', 'prototype', 'constructor'].includes(key))) {
    throw new Error('Supply at least one raw many-relation field');
  }
  const db = new DatabaseSync(filename);
  try {
    return open(db, kind, keys);
  } catch (error) {
    db.close();
    throw error;
  }
}

function open(db: DatabaseSync, kind: string, keys: string[]) {
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS fae_relation_sets (
      kind TEXT PRIMARY KEY, fields TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS fae_nodes (
      kind TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL,
      PRIMARY KEY (kind, id)
    );
    CREATE TABLE IF NOT EXISTS fae_edges (
      kind TEXT NOT NULL, owner TEXT NOT NULL, field TEXT NOT NULL,
      target TEXT NOT NULL, position INTEGER NOT NULL,
      PRIMARY KEY (kind, owner, field, target),
      FOREIGN KEY (kind, owner) REFERENCES fae_nodes(kind, id) ON DELETE CASCADE,
      FOREIGN KEY (kind, target) REFERENCES fae_nodes(kind, id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS fae_edges_by_target ON fae_edges(kind, target);
  `);
  const manifest = JSON.stringify(keys);
  db.prepare('INSERT OR IGNORE INTO fae_relation_sets VALUES (?, ?)').run(kind, manifest);
  if (db.prepare('SELECT fields FROM fae_relation_sets WHERE kind=?').get(kind)?.fields !== manifest) {
    throw new Error('Relation fields changed for this kind. Migrate the existing rows before reopening.');
  }

  const select = `SELECT n.id, n.payload, e.field, e.target FROM fae_nodes n
    LEFT JOIN fae_edges e ON e.kind=n.kind AND e.owner=n.id WHERE n.kind=?`;
  const order = ' ORDER BY n.id, e.field, e.position';
  const all = db.prepare(select + order);
  const batch = db.prepare(select + ' AND n.id IN (SELECT value FROM json_each(?))' + order);
  const insert = db.prepare('INSERT INTO fae_nodes (kind,id,payload) VALUES (?,?,?)');
  const update = db.prepare('UPDATE fae_nodes SET payload=? WHERE kind=? AND id=?');
  const remove = db.prepare('DELETE FROM fae_nodes WHERE kind=? AND id=?');
  const clear = db.prepare('DELETE FROM fae_edges WHERE kind=? AND owner=?');
  const link = db.prepare('INSERT INTO fae_edges (kind,owner,field,target,position) VALUES (?,?,?,?,?)');

  function read(ids?: string[]) {
    const rows = ids ? batch.all(kind, JSON.stringify(ids)) : all.all(kind);
    const docs = new Map<string, Document>();
    for (const row of rows) {
      const id = String(row.id);
      let doc = docs.get(id);
      if (!doc) {
        doc = JSON.parse(String(row.payload)) as Document;
        for (const key of keys) doc[key] = [];
        docs.set(id, doc);
      }
      if (row.field !== null) (doc[String(row.field)] as string[]).push(String(row.target));
    }
    return [...docs.values()];
  }

  function write(id: string, value: object, create: boolean, previous?: object) {
    const doc: Document = { ...value };
    const edges = keys.map(key => {
      const targets = doc[key] === undefined ? [] : doc[key];
      if (!Array.isArray(targets) || targets.some(item => typeof item !== 'string')) {
        throw new Error('Expected an array of ids at ' + key);
      }
      delete doc[key];
      return { key, targets };
    });
    const payload = JSON.stringify(doc);
    db.exec('BEGIN IMMEDIATE');
    try {
      if (previous && !isDeepStrictEqual(previous, read([id])[0])) {
        db.exec('ROLLBACK');
        return false;
      }
      if (create) insert.run(kind, id, payload);
      else {
        if (!update.run(payload, kind, id).changes) {
          db.exec('ROLLBACK');
          return false;
        }
        clear.run(kind, id);
      }
      for (const { key, targets } of edges) {
        targets.forEach((target, position) => link.run(kind, id, key, target, position));
      }
      db.exec('COMMIT');
      return true;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  return {
    async get(id: string) { return read([id])[0] ?? null; },
    async getMany(ids: string[]) { return read(ids); },
    async list() { return read(); },
    async insert(id: string, value: object) { write(id, value, true); },
    async replace(id: string, value: object) { return write(id, value, false); },
    async replaceIfCurrent(id: string, previous: object, next: object) { return write(id, next, false, previous); },
    async delete(id: string) { return remove.run(kind, id).changes === 1; },
    async disconnect() { db.close(); },
  };
}
