import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile, access } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import sharp from 'sharp';
import YAML from 'yaml';
import { publishedPost, toWebp } from '../scripts/add-image.mjs';
import { figureHtml, imageErrors, parseLicense, webpSize } from '../scripts/images.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = promisify(execFile);

const picture = (width, height, channels = 3) =>
  sharp({ create: { width, height, channels, background: { r: 180, g: 90, b: 30, alpha: 0.5 } } });
const entry = (over = {}) => ({
  file: 'pump.webp', title: 'Pump [3]', alt: 'A brass pump', caption: 'A similar pump, 1911.',
  creator: 'Ada "A" <Smith>', license: 'CC BY-SA 4.0', source: 'https://example.org/pump?a=1&b=2', ...over,
});
const post = (images) => ({ slug: 'my-post', images });
const BODY = '# T\n\nIntro.\n\n![A brass pump](/images/my-post/pump.webp)\n\nMore.\n';

async function tempDir(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rabbit-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('posts without images are valid', () => {
  assert.deepEqual(imageErrors({ slug: 'my-post' }, '# T\n\nText.'), []);
});

test('accepts a hero and a placed supplemental image', () => {
  assert.deepEqual(imageErrors(post([entry({ file: 'h.webp', role: 'hero' }), entry()]), BODY), []);
  const alt = 'Plan [north] at top';
  const body = '![Plan \\[north\\] at top](/images/my-post/pump.webp)';
  assert.deepEqual(imageErrors(post([entry({ alt })]), body), []);
});

test('rejects missing fields, bad licenses, bad names and misplaced images', () => {
  const fails = (images, body, re) => assert.match(imageErrors(post(images), body).join('\n'), re);
  for (const k of ['alt', 'caption', 'creator', 'title', 'license', 'source', 'file']) {
    fails([entry({ [k]: ' ' })], BODY, new RegExp(`missing \`${k}\``));
  }
  fails([entry({ license: 'CC BY-NC 4.0' })], BODY, /not allowed/);
  fails([entry({ file: '../x.webp' })], BODY, /`file` must be/);
  fails([entry({ source: 'javascript:alert(1)' })], BODY, /https URL/);
  fails([entry({ role: 'hero' }), entry({ file: 'b.webp', role: 'hero' })], '', /only one/);
  fails([entry({ role: 'hero' })], BODY, /must not also appear/);
  fails([entry()], 'No image.', /appears 0 times/);
  fails([entry()], 'Text ![A brass pump](/images/my-post/pump.webp) inline.', /stand alone/);
  fails([entry()], BODY.replace('brass', 'tin'), /alt text differs/);
  fails([], '- ![x](https://example.org/x.jpg)', /not listed/);
  fails([null], '', /missing `file`/);
  fails('pump.webp', '', /must be a list/);
});

test('license links', () => {
  assert.equal(parseLicense('CC BY-SA 3.0 DE').url, 'https://creativecommons.org/licenses/by-sa/3.0/de/');
  assert.equal(parseLicense('Public domain').url, null);
  for (const bad of ['CC BY', 'CC BY-ND 4.0', 'CC BY 4.0 DE', 'Fair use']) assert.equal(parseLicense(bad), null);
});

test('figure markup escapes text', () => {
  const html = figureHtml('my-post', entry(), { width: 10, height: 5 });
  assert.match(html, /Ada &quot;A&quot; &lt;Smith&gt;/);
  assert.match(html, /a=1&amp;b=2/);
  assert.match(html, /width="10" height="5" loading="lazy"/);
});

test('toWebp shrinks, applies orientation, strips metadata and refuses SVG', async () => {
  const jpeg = await picture(3200, 1600).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const { data, info } = await toWebp(jpeg);
  assert.deepEqual([info.width, info.height], [800, 1600]);
  assert.equal((await sharp(data).metadata()).exif, undefined);
  const small = await toWebp(await picture(300, 200).png().toBuffer());
  assert.deepEqual([small.info.width, small.info.height], [300, 200]);
  await assert.rejects(toWebp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')), /unsupported image format/);
});

test('webpSize reads every WebP variant and rejects other files', async (t) => {
  const file = path.join(await tempDir(t), 'x.webp');
  const variants = [picture(321, 123).webp(), picture(321, 123, 4).webp(), picture(321, 123).webp({ lossless: true })];
  for (const v of variants) {
    await writeFile(file, await v.toBuffer());
    assert.deepEqual(await webpSize(file), { width: 321, height: 123 });
  }
  await writeFile(file, await picture(321, 123).jpeg().toBuffer());
  await assert.rejects(webpSize(file), /not a WebP/);
});

test('images of earlier posts are protected; today\'s are not', async (t) => {
  const dir = await tempDir(t);
  await mkdir(path.join(dir, '2026/12'), { recursive: true });
  await writeFile(path.join(dir, '2026/12/2026-12-25-my-post.md'), '');
  assert.ok(await publishedPost(dir, 'my-post', '2026-12-26'));
  assert.equal(await publishedPost(dir, 'my-post', '2026-12-25'), undefined);
  assert.equal(await publishedPost(dir, 'post', '2026-12-26'), undefined);
});

test('check and build handle an illustrated article end to end', async (t) => {
  const dir = await tempDir(t);
  await cp(path.join(REPO, 'scripts'), path.join(dir, 'scripts'), { recursive: true });
  await cp(path.join(REPO, 'site'), path.join(dir, 'site'), { recursive: true });
  await symlink(path.join(REPO, 'node_modules'), path.join(dir, 'node_modules'));
  await mkdir(path.join(dir, 'state'));
  await mkdir(path.join(dir, 'posts/2026/12'), { recursive: true });
  await mkdir(path.join(dir, 'images/my-post'), { recursive: true });
  const webp = await picture(640, 480).webp().toBuffer();
  for (const f of ['hero.webp', 'pump.webp', 'unused.webp']) await writeFile(path.join(dir, 'images/my-post', f), webp);
  const fm = {
    title: 'T', date: '2026-12-25', slug: 'my-post', description: 'D', tags: ['one', 'two'], category: 'technology',
    region: 'south-asia', author: 'A (B, c)', content_type: 'ai-generated',
    images: [entry({ file: 'hero.webp', role: 'hero' }), entry()],
  };
  const p = 'posts/2026/12/2026-12-25-my-post.md';
  const body = `${BODY}\nA claim [1].\n\n## Sources\n\n1. S <https://example.org/>\n`;
  await writeFile(path.join(dir, p), `---\n${YAML.stringify(fm, { defaultStringType: 'QUOTE_DOUBLE' })}---\n\n${body}`);
  const { title, date, slug, tags, category, region } = fm;
  await writeFile(path.join(dir, 'state/publications.json'), JSON.stringify([{ title, date, slug, tags, category, region, topic: 'x', path: p }]));
  await writeFile(path.join(dir, 'README.md'), `## Articles\n\n- 2026-12-25 — [T](${p})\n`);

  const node = (script) => run(process.execPath, [`scripts/${script}`], { cwd: dir, env: { ...process.env, SITE_URL: 'https://example.net' } });
  const checked = await node('check.mjs').catch((e) => e);
  assert.match(checked.stdout, /check passed: .*1 warning/, checked.stdout);
  assert.match(checked.stdout, /unused\.webp: image is not used/);

  await node('build.mjs');
  const html = await readFile(path.join(dir, 'dist/posts/my-post/index.html'), 'utf8');
  assert.equal(html.match(/<figure/g).length, 2);
  assert.ok(html.indexOf('class="hero"') < html.indexOf('class="prose"'));
  assert.match(html, /og:image" content="https:\/\/example\.net\/images\/my-post\/hero\.webp"/);
  assert.match(html, /Pump \[3\]<\/a>/);
  assert.match(html, /href="#source-1"/);
  assert.doesNotMatch(html, /<!--figure|<p>\s*<figure/);
  await access(path.join(dir, 'dist/images/my-post/pump.webp'));
  await assert.rejects(access(path.join(dir, 'dist/images/my-post/unused.webp')));

  await rm(path.join(dir, 'images/my-post/hero.webp'));
  const failed = await node('check.mjs').catch((e) => e);
  assert.equal(failed.code, 1);
  assert.match(failed.stdout, /hero\.webp: file not found/);
});
