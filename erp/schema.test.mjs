import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeDatabase } from './schema.mjs';

for (const version of [0, 1, 2, 3, 4, 5]) {
  test(`hosted startup only reads schema version ${version}`, async () => {
    const db = {
      async get(sql) {
        assert.match(sql, /^SELECT /);
        return version ? { version } : undefined;
      },
    };
    const startup = initializeDatabase(db, { allowMigrations: false });
    if (version < 5) await assert.rejects(startup, /cannot run migrations/);
    else await startup;
  });
}

test('upgrading version 3 preserves existing balances and creates an empty partner ledger', async () => {
  const { localDatabase } = await import('./database.mjs');
  const db = localDatabase(':memory:');
  await db.exec(`CREATE TABLE erp_schema(version INTEGER PRIMARY KEY);
    INSERT INTO erp_schema VALUES(3);
    CREATE TABLE bank_opening(id INTEGER PRIMARY KEY, date TEXT, amount INTEGER);
    INSERT INTO bank_opening VALUES(1,'2025-01-01',125000);`);
  await assert.rejects(initializeDatabase(db,{allowMigrations:false}), /cannot run migrations/);
  assert.equal((await db.get('SELECT MAX(version) AS v FROM erp_schema')).v,3);
  await initializeDatabase(db);
  await initializeDatabase(db,{allowMigrations:false});
  assert.equal((await db.get('SELECT amount FROM bank_opening')).amount,125000);
  assert.deepEqual(await db.all('SELECT * FROM partner_loans'),[]);
});
