import { createERP } from '../application.mjs';
import { createClient } from '@libsql/client/web';
import { adaptLibsql } from '../libsql-database.mjs';

let ready;

async function initialize() {
  const { TURSO_DATABASE_URL, TURSO_AUTH_TOKEN, ERP_ORIGIN } = process.env;
  if (!TURSO_DATABASE_URL || !TURSO_AUTH_TOKEN || !ERP_ORIGIN) throw new Error('Configure ERP_ORIGIN and Turso production credentials.');
  const databaseUrl = new URL(TURSO_DATABASE_URL);
  if (!['libsql:', 'https:', 'wss:'].includes(databaseUrl.protocol)) throw new Error('Use a remote Turso database.');
  const db = adaptLibsql(createClient({ url: TURSO_DATABASE_URL, authToken: TURSO_AUTH_TOKEN }));
  return createERP({
    db,
    hosted: true,
    origin: ERP_ORIGIN,
    previewOrigin: process.env.ERP_ALTERNATE_ORIGIN || (process.env.VERCEL_URL ? 'https://' + process.env.VERCEL_URL : undefined),
  });
}

export default async function handler(request, response) {
  try {
    ready ??= initialize().catch(error => { ready = undefined; throw error; });
    const handle = await ready;
    const url = new URL(request.url, process.env.ERP_ORIGIN);
    const routed = request.query?.__erp_path ?? url.searchParams.get('__erp_path');
    if (url.pathname === '/api/erp' && typeof routed === 'string') url.pathname = '/' + routed.replace(/^\/+/, '');
    url.searchParams.delete('__erp_path');
    request.url = url.pathname + url.search;
    return await handle(request, response);
  } catch (error) {
    console.error('ERP hosting error:', error.code ?? error.name);
    response.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify({ error: 'ERP is temporarily unavailable.' }));
  }
}
