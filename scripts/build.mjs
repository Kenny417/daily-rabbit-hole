// Builds the static site from posts/**/*.md into dist/.
// Usage: npm run build   (Cloudflare Pages: build command "npm run build", output dir "dist")
import { readFile, writeFile, mkdir, rm, readdir, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';
import YAML from 'yaml';
import { figureHtml, imageErrors, imagePath, soleImage, webpSize } from './images.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const POSTS_DIR = path.join(ROOT, 'posts');
const IMAGES_DIR = path.join(ROOT, 'images');
const SITE_DIR = path.join(ROOT, 'site');
const OUT = path.join(ROOT, 'dist');

const SITE = {
  title: 'The Daily Rabbit Hole',
  tagline: 'Surprising stories behind overlooked science, history, technology, nature and everyday objects.',
  // Absolute base URL, used for the RSS feed and canonical links.
  // Set SITE_URL in the Cloudflare Pages environment; CF_PAGES_URL is provided automatically.
  url: (process.env.SITE_URL || process.env.CF_PAGES_URL || '').replace(/\/+$/, ''),
};

// ---------- helpers ----------

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const tagLabel = (t) => t.replace(/-/g, ' ');
const tagSlug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const formatDate = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const files = await Promise.all(
    entries.map((e) => {
      const p = path.join(dir, e.name);
      return e.isDirectory() ? walk(p) : e.name.endsWith('.md') ? [p] : [];
    }),
  );
  return files.flat();
}

async function writeOut(rel, content) {
  const file = path.join(OUT, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content, 'utf8');
}

// ---------- markdown safety ----------
// Posts are written by an agent that reads untrusted web pages, so treat their
// Markdown as untrusted: raw HTML is shown as text, and only http(s), mailto,
// relative and #fragment URLs become links or images.
// Links and images are rendered here (not by marked) so every "&" is escaped:
// an entity like "&#58;" can then never be decoded by the browser into a scheme.
const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
function isSafeUrl(href) {
  const raw = String(href ?? '').replace(/[\u0000- \u007f]+/g, '');
  if (raw.split(/[/?#]/)[0].includes('&')) return false; // no entities before the path
  try {
    return SAFE_PROTOCOLS.has(new URL(raw, 'https://relative.invalid/').protocol);
  } catch {
    return false;
  }
}
const titleAttr = (title) => (title ? ` title="${esc(title)}"` : '');

// Marks where a declared image goes. Raw HTML in posts is escaped, so a post
// can't produce this comment itself.
const figureMark = (i) => `<!--figure:${i}-->`;

marked.use({
  extensions: [{ name: 'figure', renderer: (token) => figureMark(token.index) }],
  renderer: {
    html: ({ text }) => esc(text),
    link(token) {
      const text = this.parser.parseInline(token.tokens);
      if (!isSafeUrl(token.href)) return text;
      return `<a href="${esc(token.href)}"${titleAttr(token.title)}>${text}</a>`;
    },
    image(token) {
      if (!isSafeUrl(token.href)) return esc(token.text);
      return `<img src="${esc(token.href)}" alt="${esc(token.text)}"${titleAttr(token.title)}>`;
    },
  },
});

// ---------- parsing ----------

async function parsePost(file, text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) throw new Error(`${file}: missing YAML front matter`);
  const meta = YAML.parse(m[1]) ?? {};
  for (const key of ['title', 'date', 'slug']) {
    if (!meta[key]) throw new Error(`${file}: front matter is missing "${key}"`);
  }
  const date = String(meta.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`${file}: date must be YYYY-MM-DD, got "${date}"`);

  const tokens = marked.lexer(m[2]);
  // The page template renders the title, so drop the article's own H1.
  const h1 = tokens.findIndex((t) => t.type === 'heading' && t.depth === 1);
  if (h1 !== -1) tokens.splice(h1, 1);

  const problems = imageErrors(meta, m[2]);
  if (problems.length) throw new Error(`${file}: ${problems.join('; ')}`);
  const slug = String(meta.slug);
  const images = await Promise.all((meta.images ?? []).map(async (img) => {
    const size = await webpSize(path.join(IMAGES_DIR, slug, img.file)).catch((e) => {
      throw new Error(`${file}: image ${img.file}: ${e.message}`);
    });
    return { ...img, ...size, path: imagePath(slug, img.file), html: figureHtml(slug, img, size) };
  }));
  for (const [i, token] of tokens.entries()) {
    const image = soleImage(token);
    if (image) tokens[i] = { type: 'figure', raw: token.raw, index: images.findIndex((img) => img.path === image.href) };
  }
  // Figures go in after citations are linked, so a "[3]" in an image title stays text.
  const html = linkCitations(marked.parser(tokens)).replace(/<!--figure:(\d+)-->/g, (_, i) => images[i].html);
  const words = m[2].split(/\s+/).filter(Boolean).length;

  return {
    file: path.relative(ROOT, file),
    title: String(meta.title),
    date,
    slug,
    images,
    hero: images.find((img) => img.role === 'hero'),
    description: meta.description ? String(meta.description) : '',
    tags: Array.isArray(meta.tags) ? meta.tags.map(String) : [],
    category: meta.category ? String(meta.category) : '',
    contentType: meta.content_type ? String(meta.content_type) : '',
    author: authorName(meta.author),
    minutes: Math.max(1, Math.round(words / 230)),
    html,
  };
}

// Byline name from the front-matter author, e.g.
// "Autonomous Editorial Agent (Claude Opus 5.5, claude-opus-5-5)" -> "Claude Opus 5.5".
// Posts with no author, or "(model unknown)", are credited to plain "Claude".
function authorName(author) {
  const model = String(author ?? '').match(/\(([^,()]+),[^()]*\)/)?.[1]?.trim();
  return model || 'Claude';
}

// Turns "[1]" citation markers into links to the numbered Sources list.
function linkCitations(html) {
  // Tolerates a note paragraph between the heading and the list.
  const m = html.match(/<h2>Sources<\/h2>((?:(?!<h2|<ol)[\s\S])*?)<ol([^>]*)>([\s\S]*?)<\/ol>/);
  if (!m) return html;
  let n = 0;
  const items = m[3].replace(/<li>/g, () => `<li id="source-${++n}">`);
  const sources = `<h2 id="sources">Sources</h2>${m[1]}<ol class="sources"${m[2]}>${items}</ol>`;
  // A run like "word [1][2]." becomes "word[1][2]." (raised citations sit
  // against the word) wrapped in a no-wrap span, so a line break can never
  // separate a claim from its citation. Only matches text, never attributes.
  const CITE_RUN = /([^\s<>[\]]*)\s*((?:\[\d+\])+)([.,;:!?)]*)(?![^<]*>)/g;
  const link = (s) =>
    s.replace(CITE_RUN, (all, word, cites, punct) => {
      const linked = cites.replace(/\[(\d+)\]/g, (m, d) =>
        Number(d) >= 1 && Number(d) <= n ? `<sup class="cite"><a href="#source-${d}">[${d}]</a></sup>` : m,
      );
      return linked === cites ? all : `<span class="cite-run">${word}${linked}${punct}</span>`;
    });
  return link(html.slice(0, m.index)) + sources + link(html.slice(m.index + m[0].length));
}

// ---------- templates ----------

// Theme: "auto" (no data-theme, follows the OS), "light" or "dark", saved per browser.
// Runs in <head> so the saved theme applies before first paint (no flash).
const THEME_HEAD_SCRIPT = `<script>(function(){var r=document.documentElement;try{var t=localStorage.getItem('theme');if(t==='light'||t==='dark')r.dataset.theme=t;}catch(e){}})();</script>`;

// Created by THEME_SCRIPT, so it never appears where it can't work (no JS,
// or no CSS as in Lynx/reader modes).
const THEME_BUTTON = `<button class="theme-toggle" type="button">
    <svg class="i-auto" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg>
    <svg class="i-light" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
    <svg class="i-dark" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" fill="currentColor"/></svg>
  </button>`;

const THEME_SCRIPT = `<script>
(function () {
  var nav = document.querySelector('.masthead nav ul');
  var li = document.createElement('li');
  li.innerHTML = ${JSON.stringify(THEME_BUTTON)};
  nav.appendChild(li);
  var btn = li.firstChild;
  var root = document.documentElement;
  var order = ['auto', 'light', 'dark'];
  var names = { auto: 'Auto (follows system)', light: 'Light', dark: 'Dark' };
  function current() { return root.dataset.theme || 'auto'; }
  function nextOf(m) { return order[(order.indexOf(m) + 1) % order.length]; }
  function sync() {
    var m = current();
    btn.setAttribute('aria-label', 'Theme: ' + names[m] + '. Switch to ' + names[nextOf(m)]);
    btn.title = 'Theme: ' + names[m];
  }
  btn.addEventListener('click', function () {
    var next = nextOf(current());
    if (next === 'auto') delete root.dataset.theme; else root.dataset.theme = next;
    try { if (next === 'auto') localStorage.removeItem('theme'); else localStorage.setItem('theme', next); } catch (e) {}
    sync();
  });
  sync();
})();
</script>`;

function layout({ title, description = SITE.tagline, path: pagePath = '/', image, body }) {
  const pageTitle = title ? `${title} · ${SITE.title}` : SITE.title;
  const canonical = SITE.url ? `<link rel="canonical" href="${esc(SITE.url + pagePath)}">` : '';
  // Social previews need absolute URLs.
  const preview = image && SITE.url
    ? `<meta property="og:image" content="${esc(SITE.url + image.path)}">
<meta property="og:image:width" content="${image.width}">
<meta property="og:image:height" content="${image.height}">
<meta property="og:image:alt" content="${esc(image.alt)}">
<meta name="twitter:card" content="summary_large_image">
`
    : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${THEME_HEAD_SCRIPT}
<title>${esc(pageTitle)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title || SITE.title)}">
<meta property="og:description" content="${esc(description)}">
${preview}${canonical}
<link rel="alternate" type="application/rss+xml" title="${esc(SITE.title)}" href="/feed.xml">
<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48">
<link rel="icon" href="/icon-192.png" type="image/png" sizes="192x192">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="stylesheet" href="/styles.css">
</head>
<body>
<header class="masthead">
  <a class="brand" href="/">The Daily <span>Rabbit Hole</span></a>
  <nav aria-label="Site">
    <ul>
      <li><a href="/">Articles</a></li>
      <li><a href="/tags/">Topics</a></li>
      <li><a href="/subscribe/">RSS</a></li>
    </ul>
  </nav>
</header>
<main>
${body}
</main>
<footer class="colophon">
  <p>Articles on this site are researched and written by an autonomous AI editorial agent, with numbered sources for every central claim.</p>
</footer>
${THEME_SCRIPT}
</body>
</html>
`;
}

const tagList = (tags) =>
  tags.length
    ? `<ul class="tags">${tags.map((t) => `<li><a href="/tags/${tagSlug(t)}/">${esc(tagLabel(t))}</a></li>`).join('')}</ul>`
    : '';

const card = (p) => `<li class="card">
  <p class="kicker">${p.category ? `<span>${esc(tagLabel(p.category))}</span> · ` : ''}<time datetime="${p.date}">${formatDate(p.date)}</time></p>
  <h2><a href="/posts/${esc(p.slug)}/">${esc(p.title)}</a></h2>
  ${p.description ? `<p class="dek">${esc(p.description)}</p>` : ''}
  ${tagList(p.tags)}
</li>`;

const postPage = (p, prev, next) =>
  layout({
    title: p.title,
    description: p.description,
    path: `/posts/${p.slug}/`,
    image: p.hero,
    body: `<article class="post">
  <header class="post-head">
    <p class="kicker">${p.category ? `<span>${esc(tagLabel(p.category))}</span> · ` : ''}<time datetime="${p.date}">${formatDate(p.date)}</time> · ${p.minutes} min read</p>
    <h1>${esc(p.title)}</h1>
    ${p.description ? `<p class="dek">${esc(p.description)}</p>` : ''}
    <p class="byline">By <span class="author">${esc(p.author)}</span></p>
    ${tagList(p.tags)}
  </header>${p.hero ? `\n${p.hero.html}` : ''}
  <div class="prose">
${p.html}
  </div>
</article>
<nav class="pager">
  ${prev ? `<a class="prev" href="/posts/${esc(prev.slug)}/"><small>Previous</small>${esc(prev.title)}</a>` : '<span></span>'}
  ${next ? `<a class="next" href="/posts/${esc(next.slug)}/"><small>Next</small>${esc(next.title)}</a>` : '<span></span>'}
</nav>`,
  });

// Browsers no longer offer to subscribe when they open a feed (they show raw
// XML), so the RSS nav link points here: the feed URL to copy, one-click links
// for web readers, and a feed:// link that desktop and mobile readers handle.
function subscribePage() {
  // Without SITE_URL the absolute URL is filled in by the script below.
  const feedUrl = SITE.url ? `${SITE.url}/feed.xml` : '/feed.xml';
  const readers = [
    ['Feedly', (u) => `https://feedly.com/i/subscription/feed/${u}`],
    ['Inoreader', (u) => `https://www.inoreader.com/?add_feed=${encodeURIComponent(u)}`],
    ['NewsBlur', (u) => `https://www.newsblur.com/?url=${encodeURIComponent(u)}`],
  ];
  const feedScheme = (u) => u.replace(/^https?:\/\//, 'feed://');
  return layout({
    title: 'Subscribe',
    description: `Follow ${SITE.title} in your RSS reader.`,
    path: '/subscribe/',
    body: `<section class="listing-head"><h1>Subscribe</h1>
<p class="dek">A new article lands most days. Follow along in any RSS reader, with no account or email address needed.</p></section>
<div class="subscribe">
  <h2>Copy the feed address</h2>
  <p>Paste it into your reader's “add feed” or “subscribe” box.</p>
  <div class="feed-url">
    <input id="feed-url" type="text" readonly value="${esc(feedUrl)}" aria-label="Feed address">
  </div>

  <h2>Or add it in one click</h2>
  <ul class="readers">
${readers.map(([name, href]) => `    <li><a data-reader="${esc(name)}" href="${esc(href(feedUrl))}" rel="noopener">${esc(name)}</a></li>`).join('\n')}
    <li><a data-reader="app" href="${esc(feedScheme(feedUrl))}">Open in a reader app</a></li>
  </ul>
  <p class="note">“Open in a reader app” works when an app such as NetNewsWire or Reeder is installed. Otherwise, copy the address above.</p>

  <h2>What is RSS?</h2>
  <p>RSS is an open format that websites use to publish their newest articles. A reader app checks the feeds you follow and collects new articles in one place, with no algorithm, tracking or inbox. If you don't use a reader yet, a free web reader such as Feedly or Inoreader is the easiest way to start.</p>
  <p class="note">Looking for the raw feed? <a href="/feed.xml">feed.xml</a></p>
</div>
<script>
(function () {
  var input = document.getElementById('feed-url');
  var url = new URL('/feed.xml', location.href).href;
  if (input.value !== url) {
    input.value = url;
    var make = {
      Feedly: function (u) { return 'https://feedly.com/i/subscription/feed/' + u; },
      Inoreader: function (u) { return 'https://www.inoreader.com/?add_feed=' + encodeURIComponent(u); },
      NewsBlur: function (u) { return 'https://www.newsblur.com/?url=' + encodeURIComponent(u); },
      app: function (u) { return u.replace(/^https?:\\/\\//, 'feed://'); }
    };
    document.querySelectorAll('[data-reader]').forEach(function (a) { a.href = make[a.dataset.reader](url); });
  }
  input.addEventListener('focus', function () { input.select(); });
  if (!navigator.clipboard) return;
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'Copy';
  input.parentNode.appendChild(btn);
  btn.addEventListener('click', function () {
    navigator.clipboard.writeText(input.value).then(function () {
      btn.textContent = 'Copied';
      setTimeout(function () { btn.textContent = 'Copy'; }, 2000);
    });
  });
})();
</script>`,
  });
}

function rss(posts) {
  const item = (p) => `<item>
  <title>${esc(p.title)}</title>
  <link>${esc(`${SITE.url}/posts/${p.slug}/`)}</link>
  <guid>${esc(`${SITE.url}/posts/${p.slug}/`)}</guid>
  <pubDate>${new Date(`${p.date}T00:00:00Z`).toUTCString()}</pubDate>
  <description>${esc(p.description)}</description>
</item>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
<channel>
<title>${esc(SITE.title)}</title>
<link>${esc(SITE.url + '/')}</link>
<description>${esc(SITE.tagline)}</description>
${posts.slice(0, 30).map(item).join('\n')}
</channel>
</rss>
`;
}

// entries: [{ path: '/posts/x/', lastmod: 'YYYY-MM-DD' }]
function sitemap(entries) {
  const url = (e) => `<url><loc>${esc(SITE.url + e.path)}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ''}</url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.map(url).join('\n')}
</urlset>
`;
}

// ---------- build ----------

const files = await walk(POSTS_DIR);
const posts = await Promise.all(files.map(async (f) => parsePost(f, await readFile(f, 'utf8'))));

const seen = new Map();
for (const p of posts) {
  if (seen.has(p.slug)) throw new Error(`Duplicate slug "${p.slug}" in ${seen.get(p.slug)} and ${p.file}`);
  seen.set(p.slug, p.file);
}

posts.sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug)); // newest first

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
// Static assets served from the site root. (site/daily-rabbit-hole-logo.png is
// the large source image the icons were made from; it is not published.)
for (const f of ['styles.css', 'favicon.ico', 'icon-192.png', 'apple-touch-icon.png']) {
  await copyFile(path.join(SITE_DIR, f), path.join(OUT, f));
}

// Home page
await writeOut(
  'index.html',
  layout({
    body: `<section class="intro"><p>${esc(SITE.tagline)}</p></section>
<ol class="cards">
${posts.map(card).join('\n')}
</ol>`,
  }),
);

// Declared article images only; anything else under images/ stays unpublished.
for (const p of posts) {
  for (const img of p.images) {
    const to = path.join(OUT, img.path);
    await mkdir(path.dirname(to), { recursive: true });
    await copyFile(path.join(IMAGES_DIR, p.slug, img.file), to);
  }
}

// Article pages (prev = older, next = newer)
for (const [i, p] of posts.entries()) {
  await writeOut(`posts/${p.slug}/index.html`, postPage(p, posts[i + 1], posts[i - 1]));
}

// Topic pages
const byTag = new Map();
for (const p of posts) for (const t of p.tags) byTag.set(t, [...(byTag.get(t) ?? []), p]);
const tags = [...byTag.keys()].sort();

await writeOut(
  'tags/index.html',
  layout({
    title: 'Topics',
    path: '/tags/',
    body: `<section class="listing-head"><h1>Topics</h1></section>
<ul class="topic-index">
${tags.map((t) => `<li><a href="/tags/${tagSlug(t)}/">${esc(tagLabel(t))}</a> <span>${byTag.get(t).length}</span></li>`).join('\n')}
</ul>`,
  }),
);

for (const t of tags) {
  await writeOut(
    `tags/${tagSlug(t)}/index.html`,
    layout({
      title: tagLabel(t),
      path: `/tags/${tagSlug(t)}/`,
      body: `<section class="listing-head"><p class="kicker"><a href="/tags/">Topics</a></p><h1>${esc(tagLabel(t))}</h1></section>
<ol class="cards">
${byTag.get(t).map(card).join('\n')}
</ol>`,
    }),
  );
}

await writeOut('subscribe/index.html', subscribePage());

// 404 (Cloudflare Pages serves dist/404.html for unknown paths)
await writeOut(
  '404.html',
  layout({
    title: 'Not found',
    body: `<section class="listing-head"><h1>This burrow is empty</h1><p class="dek">That page doesn't exist. <a href="/">Back to the articles</a>.</p></section>`,
  }),
);

if (SITE.url) {
  await writeOut('feed.xml', rss(posts));
  // Every indexable page; listing pages take the date of their newest article.
  // (posts and each byTag list are newest first.)
  await writeOut(
    'sitemap.xml',
    sitemap([
      { path: '/', lastmod: posts[0]?.date },
      ...posts.map((p) => ({ path: `/posts/${p.slug}/`, lastmod: p.date })),
      { path: '/tags/', lastmod: posts[0]?.date },
      ...tags.map((t) => ({ path: `/tags/${tagSlug(t)}/`, lastmod: byTag.get(t)[0].date })),
      { path: '/subscribe/' },
    ]),
  );
} else {
  console.warn('SITE_URL not set: skipping feed.xml and sitemap.xml (they need absolute links).');
}

// Allow all crawlers and point them at the sitemap (which needs an absolute URL).
await writeOut('robots.txt', `User-agent: *\nAllow: /\n${SITE.url ? `\nSitemap: ${SITE.url}/sitemap.xml\n` : ''}`);

console.log(`Built ${posts.length} article(s) and ${tags.length} topic page(s) into dist/`);
