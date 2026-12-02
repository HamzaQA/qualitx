import { AsyncLocalStorage } from 'node:async_hooks';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as wait } from 'node:timers/promises';

export function localDatabase(path) {
  const sqlite = new DatabaseSync(path);
  sqlite.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000');
  const connection = new AsyncLocalStorage();
  let tail = Promise.resolve();
  function exclusive(operation) {
    if (connection.getStore()) return operation();
    const job = tail.then(operation);
    tail = job.catch(() => {});
    return job;
  }
  return {
    get: (sql, ...args) => exclusive(() => sqlite.prepare(sql).get(...args)),
    all: (sql, ...args) => exclusive(() => sqlite.prepare(sql).all(...args)),
    run: (sql, ...args) => exclusive(() => sqlite.prepare(sql).run(...args)),
    exec: sql => exclusive(() => sqlite.exec(sql)),
    transaction: operation => exclusive(async () => {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const result = await connection.run(true, operation);
        sqlite.exec('COMMIT');
        return result;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    }),
  };
}

export async function hostedDatabase(settings) {
  const { createClient } = await import('@libsql/client');
  const client = createClient(settings);
  const connection = new AsyncLocalStorage();
  const target = () => connection.getStore() ?? client;
  async function begin(mode) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await client.transaction(mode);
      } catch (error) {
        if (error.code !== 'SQLITE_BUSY' || attempt >= 5) throw error;
        await wait(25 * 2 ** attempt);
      }
    }
  }
  const execute = (sql, args) => target().execute({ sql, args });
  return {
    async get(sql, ...args) { return (await execute(sql, args)).rows[0]; },
    async all(sql, ...args) { return (await execute(sql, args)).rows; },
    async run(sql, ...args) {
      const { rowsAffected, lastInsertRowid } = await execute(sql, args);
      return { changes: rowsAffected, lastInsertRowid };
    },
    exec: sql => target().executeMultiple(sql),
    batch: statements => target().batch(statements),
    transaction: async (operation, mode = 'write') => {
      const transaction = await begin(mode);
      try {
        const result = await connection.run(transaction, operation);
        await transaction.commit();
        return result;
      } catch (error) {
        await transaction.rollback();
        throw error;
      } finally {
        transaction.close();
      }
    },
  };
}
