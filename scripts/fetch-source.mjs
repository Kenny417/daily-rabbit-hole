// Downloads one research document into .research-cache/ for the editorial
// agent, which replaces a blanket curl permission. See download.mjs for the
// network safeguards; this can only write a plain file name inside .research-cache/.
// Usage: npm run fetch-source -- <https-url> <file-name>
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { download } from './download.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, '.research-cache');

function fail(msg) {
  console.error(`fetch-source: ${msg}`);
  process.exit(1);
}

const [url, name] = process.argv.slice(2);
if (!url || !name || process.argv.length > 4) fail('usage: npm run fetch-source -- <https-url> <file-name>');
if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(name) || name.includes('..')) {
  fail('file name must be a plain name like "nansen-p120.pdf" (letters, digits, . _ -)');
}

const { data, url: finalUrl, type } = await download(url).catch((e) => fail(e.message));
await mkdir(CACHE, { recursive: true });
await writeFile(path.join(CACHE, name), data);
console.log(`saved ${data.length} bytes from ${finalUrl} to .research-cache/${name} (${type || 'unknown type'})`);
