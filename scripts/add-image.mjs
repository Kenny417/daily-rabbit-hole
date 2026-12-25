// Downloads one openly licensed image for an article and saves a web-sized
// copy, without metadata, as images/<article-slug>/<name>.webp.
// Usage: npm run add-image -- <https-url> <article-slug> <name>.webp
// Running it again with the same name replaces the file, but images of
// articles from earlier days can't be changed.
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { download } from './download.mjs';
import { IMAGE_FILE_RE, IMAGE_SLUG_RE } from './images.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAX_SIDE = 1600;
const TARGET_BYTES = 500 * 1024;
const FORMATS = ['jpeg', 'png', 'webp', 'tiff', 'gif'];

// Returns { data, info } as sharp does; lowers quality if the file is large.
export async function toWebp(input) {
  const { default: sharp } = await import('sharp');
  const { format } = await sharp(input).metadata();
  if (!FORMATS.includes(format)) throw new Error(`unsupported image format "${format}" (use ${FORMATS.join(', ')})`);
  let out;
  for (const quality of [80, 65, 50]) {
    out = await sharp(input, { autoOrient: true })
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality })
      .toBuffer({ resolveWithObject: true });
    if (out.data.length <= TARGET_BYTES) break;
  }
  return out;
}

// The earlier-dated post that owns this slug, if any.
export async function publishedPost(postsDir, slug, today) {
  const files = await readdir(postsDir, { recursive: true }).catch(() => []);
  return files.find((f) => {
    const m = path.basename(f).match(/^(\d{4}-\d{2}-\d{2})-(.+)\.md$/);
    return m && m[2] === slug && m[1] < today;
  });
}

async function main([url, slug, name, ...rest]) {
  if (!url || !slug || !name || rest.length) throw new Error('usage: npm run add-image -- <https-url> <article-slug> <name>.webp');
  if (!IMAGE_SLUG_RE.test(slug)) throw new Error('article slug must be lowercase kebab-case, without the date');
  if (!IMAGE_FILE_RE.test(name)) throw new Error('image name must look like "crater-tunnel-1923.webp"');
  const now = new Date();
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const owner = await publishedPost(path.join(ROOT, 'posts'), slug, today);
  if (owner) throw new Error(`posts/${owner} is already published; its images can't be changed`);

  const { data: original, url: finalUrl } = await download(url);
  const { data, info } = await toWebp(original);
  const dir = path.join(ROOT, 'images', slug);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, name), data);
  console.log(`saved images/${slug}/${name} (${info.width}x${info.height}, ${Math.round(data.length / 1024)} KB) from ${finalUrl}`);
  if (info.width < 800) console.log('note: under 800px wide, so too small for a hero image');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`add-image: ${e.message}`);
    process.exitCode = 1;
  });
}
