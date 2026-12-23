import { readFileSync, realpathSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { createERP } from './application.mjs';
import { localDatabase } from './database.mjs';

// This launcher has no remote connection or import step. Fail closed if the copy is missing.
const dir = fileURLToPath(new URL('./.data/local/', import.meta.url));
const file = dir + 'erp.sqlite';
if (!statSync(file).size || realpathSync(file) !== file) throw new Error('Expected the existing local ERP database.');
process.umask(0o077);
process.env.ERP_ADMIN_PASSWORD = readFileSync(dir + 'admin-password.txt','utf8').trim();
process.env.ERP_DOCUMENT_KEY = readFileSync(dir + 'document-key.txt','utf8').trim();
const port = 4198;
const origin = 'http://127.0.0.1:' + port;
const handler = await createERP({ db:localDatabase(file), origin, port });
createServer((request,response) => {
  if (request.headers.host !== '127.0.0.1:' + port) {
    response.writeHead(403);
    return response.end();
  }
  return handler(request,response);
}).listen(port,'127.0.0.1',()=>console.log('Persistent local ERP at ' + origin));
