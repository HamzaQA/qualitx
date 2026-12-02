import { AsyncLocalStorage } from 'node:async_hooks';
import { setTimeout as wait } from 'node:timers/promises';

export function adaptLibsql(client) {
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
