import { constants, copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { encryptDocument } from './document-crypto.mjs';

const [sourceInput, destinationInput] = process.argv.slice(2);
const secret = process.env.ERP_DOCUMENT_KEY;
if (!sourceInput || !destinationInput || !/^[a-f0-9]{64}$/i.test(secret ?? '')) {
  throw new Error('Set ERP_DOCUMENT_KEY and run: node erp/export-demo.mjs <demo database> <new erp.sqlite>');
}
const source = resolve(sourceInput);
const destination = resolve(destinationInput);
if (!/^demo-\d+(?:-[^.]+)?\.sqlite$/.test(basename(source)) || !existsSync(source)) {
  throw new Error('Choose an existing ERP demo database as the source.');
}
if (existsSync(destination)) throw new Error('The destination already exists. Use a new database path.');

process.umask(0o077);
const staging = mkdtempSync(join(dirname(destination), '.erp-export-'));
const snapshot = join(staging, 'erp.sqlite');
try {
  const live = new DatabaseSync(source, { readOnly: true });
  try {
    live.prepare('VACUUM INTO ?').run(snapshot);
  } finally {
    live.close();
  }
  const db = new DatabaseSync(snapshot);
  try {
    db.exec('PRAGMA secure_delete=ON; PRAGMA journal_mode=DELETE; BEGIN IMMEDIATE');
    db.exec('DELETE FROM users WHERE id=0; DELETE FROM erp_sessions;');
    const update = db.prepare('UPDATE documents SET payload=? WHERE employee=? AND kind=?');
    const key = Buffer.from(secret, 'hex');
    for (const { employee, kind, payload } of db.prepare('SELECT employee,kind,payload FROM documents').all()) {
      update.run(encryptDocument(key, payload, employee, kind), employee, kind);
    }
    db.exec('COMMIT; VACUUM');
    if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error('Database integrity check failed.');
  } finally {
    db.close();
  }
  copyFileSync(snapshot, destination, constants.COPYFILE_EXCL);
  console.log('Production-format database exported. The local source was preserved.');
} finally {
  rmSync(staging, { recursive: true, force: true });
}
