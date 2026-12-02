import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createERP } from './application.mjs';
import { localDatabase } from './database.mjs';

const demo = process.argv.includes('--demo');
const port = Number(process.env.ERP_PORT || process.env.PORT || 4174);
const bindHost = demo ? '127.0.0.1' : (process.env.ERP_BIND_HOST || '127.0.0.1');
const origin = process.env.ERP_ORIGIN || `http://127.0.0.1:${port}`;
const directory = process.env.ERP_DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || fileURLToPath(new URL('./.data/', import.meta.url));
if (process.env.RAILWAY_ENVIRONMENT_ID &&
    (!process.env.RAILWAY_VOLUME_MOUNT_PATH || resolve(directory) !== resolve(process.env.RAILWAY_VOLUME_MOUNT_PATH))) {
  throw new Error('Mount a persistent volume at ERP_DATA_DIR before starting the ERP on Railway.');
}
process.umask(0o077);
mkdirSync(directory, { recursive: true, mode: 0o700 });
const db = localDatabase(resolve(directory, demo ? `demo-${port}.sqlite` : 'erp.sqlite'));
const handler = await createERP({ db, demo, origin, port });
createServer(handler).listen(port, bindHost, () => console.log(`Qualitx ERP listening at ${origin}${demo ? ' (demo)' : ''}`));
