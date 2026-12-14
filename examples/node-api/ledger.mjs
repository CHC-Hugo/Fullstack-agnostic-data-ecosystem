import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';

const transfer = z.strictObject({
  from: z.string().min(1), to: z.string().min(1),
  cents: z.int().positive(),
  at: z.iso.datetime({ offset: true }).refine(value => Number.isFinite(Date.parse(value))),
}).refine(({ from, to }) => from !== to);

export function createLedger() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE balances (id TEXT PRIMARY KEY, cents INTEGER NOT NULL, updated_at TEXT);
    INSERT INTO balances VALUES ('a', 1000, NULL), ('b', 25, NULL);
  `);
  const get = db.prepare('SELECT cents, updated_at FROM balances WHERE id=?');
  const change = db.prepare('UPDATE balances SET cents=cents+?, updated_at=? WHERE id=?');

  function move(body) {
    const parsed = transfer.safeParse(body);
    if (!parsed.success) return [422, { code: 'INVALID_TRANSFER' }];
    const { from, to, cents, at } = parsed.data;
    const utc = new Date(at).toISOString();
    // No awaits while holding this connection's write transaction.
    db.exec('BEGIN IMMEDIATE');
    try {
      const source = get.get(from);
      if (!source) throw { status: 404, code: 'ACCOUNT_NOT_FOUND' };
      if (source.cents < cents) throw { status: 409, code: 'INSUFFICIENT_FUNDS' };
      change.run(-cents, utc, from);
      if (!change.run(cents, utc, to).changes) throw { status: 404, code: 'ACCOUNT_NOT_FOUND' };
      db.exec('COMMIT');
      return [200, { updated_at: utc }];
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  return {
    move,
    balance(id) {
      const row = get.get(id);
      return row ? [200, row] : [404, { code: 'ACCOUNT_NOT_FOUND' }];
    },
    close: () => db.close(),
  };
}
