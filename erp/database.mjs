import { AsyncLocalStorage } from 'node:async_hooks';
import { DatabaseSync } from 'node:sqlite';
import { adaptLibsql } from './libsql-database.mjs';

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
  const { createClient } = settings.url.startsWith('file:')
    ? await import('@libsql/client')
    : await import('@libsql/client/web');
  return adaptLibsql(createClient(settings));
}
