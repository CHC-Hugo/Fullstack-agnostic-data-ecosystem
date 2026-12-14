import mysql, { type ResultSetHeader, type RowDataPacket } from 'mysql2/promise';
import type { DocumentStore } from '@faehq/core/repository';
import type { MysqlAdapterConfig } from './types.js';

// MariaDB exposes JSON as text while mysql2 normally decodes native MySQL JSON.
function payload(row: RowDataPacket): unknown {
  return typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
}

export function createMysqlDocumentStore(config: MysqlAdapterConfig, kind = 'order'): DocumentStore {
  const { host, port, user, password, database } = config;
  const pool = mysql.createPool({ host, port, user, password, database });
  return {
    async get(id) {
      const [rows] = await pool.execute<RowDataPacket[]>(
        'SELECT payload FROM fae_documents WHERE kind=? AND id=?', [kind, id]);
      return rows.length ? payload(rows[0]) : null;
    },
    async getMany(ids) {
      if (!ids.length) return [];
      const placeholders = ids.map(() => '?').join(',');
      const [rows] = await pool.execute<RowDataPacket[]>(
        `SELECT payload FROM fae_documents WHERE kind=? AND id IN (${placeholders})`, [kind, ...ids]);
      return rows.map(payload);
    },
    async list() {
      const [rows] = await pool.execute<RowDataPacket[]>(
        'SELECT payload FROM fae_documents WHERE kind=? ORDER BY id', [kind]);
      return rows.map(payload);
    },
    async insert(id, value) {
      await pool.execute('INSERT INTO fae_documents (kind,id,payload) VALUES (?,?,?)',
        [kind, id, JSON.stringify(value)]);
    },
    async replace(id, value) {
      const [result] = await pool.execute<ResultSetHeader>(
        'UPDATE fae_documents SET payload=? WHERE kind=? AND id=?', [JSON.stringify(value), kind, id]);
      return result.affectedRows === 1;
    },
    async delete(id) {
      const [result] = await pool.execute<ResultSetHeader>(
        'DELETE FROM fae_documents WHERE kind=? AND id=?', [kind, id]);
      return result.affectedRows === 1;
    },
    async disconnect() { await pool.end(); },
  };
}
