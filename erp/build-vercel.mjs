import { cpSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const assets = new URL('./public/', import.meta.url);
const output = process.argv[2];
if (!output) {
  cpSync(assets, new URL('./dist/', import.meta.url), { recursive: true });
} else {
  const functionRoot = resolve(output, 'functions/api/erp.func');
  const { handler } = JSON.parse(readFileSync(resolve(functionRoot, '.vc-config.json'), 'utf8'));
  cpSync(assets, resolve(functionRoot, dirname(dirname(handler)), 'public'), { recursive: true });
}
