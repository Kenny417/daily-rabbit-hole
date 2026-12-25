// Article images: front-matter validation, credits and <figure> markup, shared
// by check.mjs and build.mjs. Deliberately does not load sharp, so a problem
// with that native module can never stop a check or a site build.
import { readFile } from 'node:fs/promises';
import { marked } from 'marked';

export const IMAGE_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const IMAGE_FILE_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*\.webp$/;
export const imagePath = (slug, file) => `/images/${slug}/${file}`;

const FIELDS = ['file', 'title', 'alt', 'caption', 'creator', 'license', 'source'];

// Accepted licenses -> { url } (null when there is no deed to link), else null.
export function parseLicense(license) {
  if (license === 'Public domain') return { url: null, modifiedNotice: false };
  if (license === 'CC0 1.0') return { url: 'https://creativecommons.org/publicdomain/zero/1.0/', modifiedNotice: false };
  const m = String(license).match(/^CC (BY|BY-SA) (1\.0|2\.0|2\.5|3\.0|4\.0)(?: ([A-Z]{2}))?$/);
  if (!m || (m[3] && m[2] === '4.0')) return null; // 4.0 has no country versions
  const port = m[3] ? `${m[3].toLowerCase()}/` : '';
  return { url: `https://creativecommons.org/licenses/${m[1].toLowerCase()}/${m[2]}/${port}`, modifiedNotice: true };
}

function isHttps(value) {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

// A paragraph holding exactly one image; anything else can't become a figure.
export function soleImage(token) {
  if (token.type !== 'paragraph') return null;
  const parts = token.tokens.filter((t) => !(t.type === 'text' && !t.text.trim()));
  return parts.length === 1 && parts[0].type === 'image' ? parts[0] : null;
}

// Problems with a post's `images` front matter and its use in the body.
export function imageErrors(fm, body) {
  const errors = [];
  const images = fm.images ?? [];
  if (!Array.isArray(images)) return ['`images` must be a list'];
  if (images.length && !IMAGE_SLUG_RE.test(fm.slug)) return ['`images` needs a valid kebab-case `slug`'];

  const byPath = new Map();
  images.forEach((img, i) => {
    const where = `images[${i}]`;
    for (const k of FIELDS) {
      if (typeof img?.[k] !== 'string' || !img[k].trim()) errors.push(`${where}: missing \`${k}\` (must be text)`);
    }
    if (img?.file && !IMAGE_FILE_RE.test(img.file)) errors.push(`${where}: \`file\` must be a name like "crater-tunnel-1923.webp"`);
    if (img?.license && !parseLicense(img.license)) {
      errors.push(`${where}: license "${img.license}" is not allowed (use Public domain, CC0 1.0, CC BY x.y or CC BY-SA x.y)`);
    }
    if (img?.source && !isHttps(img.source)) errors.push(`${where}: \`source\` must be an https URL`);
    if (img?.role !== undefined && img.role !== 'hero') errors.push(`${where}: \`role\` can only be "hero"`);
    if (!img?.file) return;
    const p = imagePath(fm.slug, img.file);
    if (byPath.has(p)) errors.push(`${where}: "${img.file}" is listed twice`);
    byPath.set(p, img);
  });
  if (images.filter((img) => img?.role === 'hero').length > 1) errors.push('only one image can have `role: "hero"`');

  const tokens = marked.lexer(body);
  const standalone = new Set(tokens.map(soleImage).filter(Boolean));
  const placed = new Map();
  marked.walkTokens(tokens, (t) => {
    if (t.type !== 'image') return;
    const img = byPath.get(t.href);
    if (!img) return errors.push(`body image ${t.href} is not listed in \`images\``);
    if (img.role === 'hero') return errors.push(`hero image ${t.href} must not also appear in the body`);
    if (!standalone.has(t)) errors.push(`body image ${t.href} must stand alone in its own paragraph`);
    if (altText(t) !== img.alt) errors.push(`body image ${t.href}: alt text differs from \`images\``);
    placed.set(t.href, (placed.get(t.href) ?? 0) + 1);
  });
  for (const [p, img] of byPath) {
    const n = placed.get(p) ?? 0;
    if (img.role !== 'hero' && n !== 1) errors.push(`image ${p} appears ${n} times in the body (expected once)`);
  }
  return errors;
}

// Alt text as plain text, with Markdown escapes such as \[ resolved.
const altText = (token) => token.text.replace(/\\([!-/:-@[-`{-~])/g, '$1');

// Width and height from a WebP header.
export async function webpSize(file) {
  const b = await readFile(file);
  if (b.length >= 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const chunk = b.toString('latin1', 12, 16);
    if (chunk === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    if (chunk === 'VP8X') return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
    if (chunk === 'VP8L') {
      const bits = b.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
  }
  throw new Error('not a WebP image (add images with `npm run add-image`)');
}

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// img: a validated `images` entry; size: { width, height }.
export function figureHtml(slug, img, size) {
  const hero = img.role === 'hero';
  const license = parseLicense(img.license);
  const licenseHtml = license.url ? `<a href="${esc(license.url)}" rel="license">${esc(img.license)}</a>` : esc(img.license);
  return `<figure${hero ? ' class="hero"' : ''}>
  <img src="${esc(imagePath(slug, img.file))}" alt="${esc(img.alt)}" width="${size.width}" height="${size.height}" ${hero ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">
  <figcaption>${esc(img.caption)} <span class="credit">Image: <a href="${esc(img.source)}">${esc(img.title)}</a>, ${esc(img.creator)}. ${licenseHtml}${license.modifiedNotice ? ' (resized and converted)' : ''}.</span></figcaption>
</figure>`;
}
