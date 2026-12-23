import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { hostedDatabase } from './database.mjs';
import { encryptDocument } from './document-crypto.mjs';
import { initializeDatabase, initialProjects } from './schema.mjs';

const tables = ['users', 'budget', 'bank_opening', 'payroll', 'salary_payouts',
  'employee_loans', 'partner_loans', 'personal_loans', 'bank_transfers', 'employees', 'documents', 'projects', 'expenses', 'income'];

export async function importDemo(source, db, key) {
  const snapshot = new DatabaseSync(source, { readOnly: true });
  const records = new Map();
  try {
    snapshot.exec('BEGIN');
    if (snapshot.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error('The source database failed its integrity check.');
    for (const table of tables) {
      if (['partner_loans','personal_loans'].includes(table) && !snapshot.prepare('SELECT 1 FROM sqlite_schema WHERE name=?').get(table)) {
        records.set(table, []);
        continue;
      }
      const where = table === 'users' ? ' WHERE id<>0' : '';
      records.set(table, snapshot.prepare(`SELECT * FROM ${table}${where}`).all());
    }
  } finally {
    snapshot.close();
  }

  for (const row of records.get('documents')) {
    if (row.payload.byteLength > 4_000_000) throw new Error('An existing image exceeds the hosted response limit. Resize it in the local ERP before importing.');
    row.payload = encryptDocument(key, row.payload, row.employee, row.kind);
  }

  await initializeDatabase(db);
  await db.transaction(async () => {
    const contents = await db.get('SELECT ' + tables.filter(table => !['projects', 'budget'].includes(table))
      .map(table => `(SELECT COUNT(*) FROM ${table}) AS ${table}`).join(', '));
    const budget = await db.get('SELECT salary,office FROM budget WHERE id=1');
    const projects = await db.all('SELECT name FROM projects ORDER BY id');
    const defaults = projects.length === initialProjects.length && projects.every((row, index) => row.name === initialProjects[index]);
    if (Object.values(contents).some(Boolean) || budget.salary || budget.office || !defaults) {
      throw new Error('The hosted ERP already has data. Import requires a fresh database.');
    }
    await db.run('DELETE FROM projects');
    await db.run('DELETE FROM budget');

    for (const table of tables) {
      const rows = records.get(table);
      if (!rows.length) continue;
      const columns = Object.keys(rows[0]);
      if (columns.some(column => !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(column))) throw new Error('Unexpected database schema.');
      const sql = `INSERT INTO ${table}(${columns.join(',')}) VALUES(${columns.map(() => '?').join(',')})`;
      const batchSize = table === 'documents' ? 1 : 60;
      for (let i = 0; i < rows.length; i += batchSize) {
        await db.batch(rows.slice(i, i + batchSize).map(row => ({ sql, args: columns.map(column => row[column]) })));
      }
    }
  });
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const source = process.argv[2];
  const { TURSO_DATABASE_URL, TURSO_AUTH_TOKEN, ERP_DOCUMENT_KEY } = process.env;
  if (!source || !/^demo-\d+(?:-[^.]+)?\.sqlite$/.test(basename(source)) ||
      !TURSO_DATABASE_URL || !['libsql:', 'https:', 'wss:'].includes(new URL(TURSO_DATABASE_URL).protocol) ||
      !TURSO_AUTH_TOKEN || !/^[a-f0-9]{64}$/i.test(ERP_DOCUMENT_KEY ?? '')) {
    throw new Error('Set the Turso credentials and document key, then pass a local ERP demo database path.');
  }
  const db = await hostedDatabase({ url: TURSO_DATABASE_URL, authToken: TURSO_AUTH_TOKEN });
  await importDemo(resolve(source), db, Buffer.from(ERP_DOCUMENT_KEY, 'hex'));
  console.log('Imported the local ERP records into the empty hosted database.');
}
