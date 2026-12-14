import { access, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const outputDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '../dist/smmb-web/browser');
const indexPath = resolve(outputDirectory, 'index.html');
const configPath = resolve(outputDirectory, 'config.json');
const staging = process.argv.includes('--staging') || process.env.SMMB_ENV === 'staging';

await access(indexPath);
await writeFile(
  configPath,
  `${JSON.stringify({ apiBase: staging ? '/smmb-staging-api' : '/smmb-api', devTools: false, environment: staging ? 'staging' : 'production' }, null, 2)}\n`,
  'utf8',
);
console.log(`Wrote hub runtime config (${staging ? 'staging' : 'production'}) to ${configPath}`);
