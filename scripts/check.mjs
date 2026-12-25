// Validates the publication before commit: post front matter, the
// state/publications.json index and the README Articles list must all agree.
// Usage: npm run check   (exit code 1 on any error; warnings don't fail)
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { imageErrors, imagePath, webpSize } from './images.mjs';
import { CATEGORIES, REGIONS } from './taxonomy.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
const errors = [];
const warnings = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);
const warn = (where, msg) => warnings.push(`${where}: ${msg}`);

const REQUIRED = ['title', 'date', 'slug', 'description', 'tags', 'author', 'content_type'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const NOTES_RULE_SINCE = '2026-12-05';
const FILE_RE =/^posts\/(\d{4})\/(\d{2})\/(\d{4}-\d{2}-\d{2})-([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(entries.map((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  }));
  return nested.flat();
}

// ---------- posts ----------

const posts = new Map(); // path -> front matter
const slugs = new Map(); // slug -> path
const usedImages = new Set(); // images/<slug>/<file>
for (const file of (await walk(path.join(ROOT, 'posts'))).sort()) {
  const where = rel(file);
  if (!file.endsWith('.md')) {
    err(where, 'unexpected non-Markdown file in posts/');
    continue;
  }
  const text = await readFile(file, 'utf8');
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!m) {
    err(where, 'missing front matter block');
    continue;
  }
  let fm;
  try {
    fm = YAML.parse(m[1]) || {};
  } catch (e) {
    err(where, `front matter is not valid YAML: ${e.message.split('\n')[0]}`);
    continue;
  }
  posts.set(where, fm);

  for (const k of REQUIRED) if (fm[k] === undefined || fm[k] === '') err(where, `missing \`${k}\``);
  if (typeof fm.date !== 'string' || !DATE_RE.test(fm.date)) err(where, '`date` must be a quoted "YYYY-MM-DD" string');
  if (!Array.isArray(fm.tags) || fm.tags.length < 2 || fm.tags.length > 4) err(where, '`tags` must be a list of 2–4 labels');

  const fp = where.match(FILE_RE);
  if (!fp) {
    err(where, 'path must be posts/YYYY/MM/YYYY-MM-DD-short-slug.md');
  } else {
    const [, y, mo, d, slug] = fp;
    if (!d.startsWith(`${y}-${mo}-`)) err(where, 'year/month folders do not match the file date');
    if (fm.date && fm.date !== d) err(where, `\`date\` ${fm.date} does not match file name date ${d}`);
    if (fm.slug && fm.slug !== slug) err(where, `\`slug\` "${fm.slug}" does not match file name slug "${slug}"`);
  }

  if (fm.category === undefined) err(where, 'missing `category`');
  else if (!CATEGORIES.includes(fm.category)) err(where, `unknown category "${fm.category}" (allowed: ${CATEGORIES.join(', ')})`);
  if (fm.region === undefined) err(where, 'missing `region`');
  else if (!REGIONS.includes(fm.region)) err(where, `unknown region "${fm.region}" (allowed: ${REGIONS.join(', ')})`);

  // build.mjs serves every post at /posts/<slug>/ and fails on a repeat.
  if (fm.slug) {
    if (slugs.has(fm.slug)) err(where, `slug "${fm.slug}" is already used by ${slugs.get(fm.slug)}`);
    else slugs.set(fm.slug, where);
  }

  const body = m[2];
  const h1s = body.split('\n').filter((l) => /^# \S/.test(l)).length;
  if (h1s !== 1) err(where, `body must have exactly one H1 heading (found ${h1s})`);
  checkSources(where, body, fm.date);

  const imageProblems = imageErrors(fm, body);
  for (const e of imageProblems) err(where, e);
  if (!imageProblems.length) {
    for (const img of fm.images ?? []) {
      const file = imagePath(fm.slug, img.file).slice(1);
      usedImages.add(file);
      await webpSize(path.join(ROOT, file)).catch((e) => err(where, `${file}: ${e.code === 'ENOENT' ? 'file not found' : e.message}`));
    }
  }
}

// build.mjs links "[N]" markers to the Nth item of the numbered list under
// "## Sources"; anything else silently leaves citations unlinked.
function checkSources(where, body, date) {
  const lines = body.split('\n');
  const start = lines.findIndex((l) => /^##\s+Sources\s*$/.test(l));
  if (start === -1) return err(where, 'no "## Sources" section');
  let end = lines.findIndex((l, i) => i > start && /^#{1,2}\s/.test(l));
  if (end === -1) end = lines.length;
  const section = lines.slice(start + 1, end);
  const items = section.filter((l) => /^\d+\.\s/.test(l));
  if (!items.length) return err(where, 'Sources must be a numbered list ("1. …")');
  if (section.some((l) => /^[-*+]\s/.test(l))) err(where, 'Sources mixes bullet items with the numbered list');
  const lastItem = section.findLastIndex((l) => /^\d+\.\s/.test(l));
  // Earlier posts stay exactly as written (they record how the project
  // evolved); the rule against notes after Sources starts with this date.
  if (!(date < NOTES_RULE_SINCE) && section.slice(lastItem + 1).some((l) => l.trim() && !/^\s/.test(l))) {
    warn(where, 'text after the Sources list (put notes in the run log)');
  }
  const n = items.length;
  const prose = lines.slice(0, start).join('\n').replace(/`[^`]*`/g, '');
  const cited = new Set([...prose.matchAll(/\[(\d+)\](?!\()/g)].map((c) => Number(c[1])));
  for (const c of [...cited].sort((a, b) => a - b)) {
    if (c < 1 || c > n) err(where, `citation [${c}] has no matching source (Sources lists ${n})`);
  }
  if (!cited.size) warn(where, 'no inline [N] citations');
}

// ---------- state/publications.json ----------

const indexPath = 'state/publications.json';
let index = [];
try {
  index = JSON.parse(await readFile(path.join(ROOT, indexPath), 'utf8'));
  if (!Array.isArray(index)) {
    err(indexPath, 'must be a JSON array');
    index = [];
  }
} catch (e) {
  err(indexPath, `cannot be read as JSON: ${e.message}`);
}

const indexed = new Map();
index.forEach((r, i) => {
  const where = `${indexPath}[${i}]`;
  for (const k of ['date', 'slug', 'title', 'topic', 'path', 'tags']) if (r?.[k] === undefined) err(where, `missing \`${k}\``);
  if (!r?.path) return;
  if (indexed.has(r.path)) err(where, `duplicate record for ${r.path}`);
  indexed.set(r.path, r);
  const fm = posts.get(r.path);
  if (!fm) return err(where, `path ${r.path} has no matching post`);
  for (const k of ['date', 'slug', 'title']) if (fm[k] !== r[k]) err(where, `\`${k}\` differs from the post's front matter`);
  if (JSON.stringify(fm.tags) !== JSON.stringify(r.tags)) err(where, '`tags` differ from the post\'s front matter');
  for (const k of ['category', 'region']) {
    if (fm[k] !== undefined && r[k] !== fm[k]) err(where, `\`${k}\` missing or different from the post's front matter`);
  }
});
for (const p of posts.keys()) if (!indexed.has(p)) err(p, `not listed in ${indexPath}`);

// ---------- README.md ----------

const readme = await readFile(path.join(ROOT, 'README.md'), 'utf8').catch(() => null);
if (readme === null) {
  err('README.md', 'missing');
} else {
  const section = readme.split(/^## Articles\s*$/m)[1];
  if (section === undefined) {
    err('README.md', 'no "## Articles" section');
  } else {
    const items = section.split(/^## /m)[0].split('\n').filter((l) => l.startsWith('- '));
    const seen = new Map();
    let prev = '';
    for (const line of items) {
      const m = line.match(/^- (\d{4}-\d{2}-\d{2}) — \[(.+)\]\((posts\/[^)]+\.md)\)$/);
      if (!m) {
        err('README.md', `malformed Articles line: ${line}`);
        continue;
      }
      const [, date, title, p] = m;
      seen.set(p, (seen.get(p) || 0) + 1);
      if (date < prev) err('README.md', `out of chronological order at ${date}`);
      prev = date;
      const fm = posts.get(p);
      if (!fm) err('README.md', `links to missing post ${p}`);
      else if (fm.title !== title || fm.date !== date) err('README.md', `date or title for ${p} differs from the post`);
    }
    for (const p of posts.keys()) {
      const n = seen.get(p) || 0;
      if (n !== 1) err('README.md', `${p} is listed ${n} times (expected once)`);
    }
  }
}

// ---------- stray files ----------

for (const f of await walk(path.join(ROOT, 'state'))) {
  if (rel(f) !== indexPath) err(rel(f), 'unexpected file in state/ (leftover temporary file?)');
}

// Only a warning: the job can't delete files, and build.mjs ignores these.
for (const f of await walk(path.join(ROOT, 'images'))) {
  if (!usedImages.has(rel(f))) warn(rel(f), 'image is not used by any article');
}

// ---------- report ----------

for (const w of warnings) console.log(`warning  ${w}`);
for (const e of errors) console.log(`ERROR    ${e}`);
console.log(errors.length
  ? `\ncheck failed: ${errors.length} error(s), ${warnings.length} warning(s)`
  : `\ncheck passed: ${posts.size} post(s), ${index.length} index record(s), ${warnings.length} warning(s)`);
process.exitCode = errors.length ? 1 : 0;
