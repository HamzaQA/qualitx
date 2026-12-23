import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeDatabase } from './schema.mjs';

for (const version of [0, 1, 2, 3, 4]) {
  test(`hosted startup only reads schema version ${version}`, async () => {
    const db = {
      async get(sql) {
        assert.match(sql, /^SELECT /);
        return version ? { version } : undefined;
      },
    };
    const startup = initializeDatabase(db, { allowMigrations: false });
    if (version < 3) await assert.rejects(startup, /cannot run migrations/);
    else await startup;
  });
}
