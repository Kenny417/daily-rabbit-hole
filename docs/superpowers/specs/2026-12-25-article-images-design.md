# Article images: design and plan

Approved by the project owner on 2026-12-25.

**Intent:** new articles should carry a hero image when a suitable one exists, and
supplemental images where they help. Every image has alt text and a visible credit.

**Non-goals:** no images on already published posts, no thumbnails on listing pages or
in RSS, no AI-generated images. A missing image never blocks an article.

## Approaches

1. **Local copies plus structured front matter (chosen).** Credits can be validated and
   rendered consistently, and pages do not depend on third-party hosts.
2. Hotlinks: no storage, but links break and readers' browsers contact third parties.
3. Plain Markdown images with a hand-written credit: simplest, but nothing can enforce it.

## Decisions

- `npm run add-image -- <https-url> <article-slug> <name>.webp` downloads through the same
  guarded code as `fetch-source` and writes `images/<slug>/<name>.webp`: at most 1600px on
  the long side, metadata stripped. It refuses to touch images of earlier days' articles.
- Front matter `images` is a list of `file`, `title`, `alt`, `caption`, `creator`,
  `license`, `source`, and optionally `role: "hero"` (at most one).
- Non-hero images are placed in the body, alone in a paragraph, as
  `![same alt text](/images/<slug>/<file>)`. That path also renders on GitHub.
- Licenses: `Public domain`, `CC0 1.0`, `CC BY x.y`, `CC BY-SA x.y` (with an optional
  country code for ported licenses, e.g. `CC BY-SA 3.0 DE`). License links are derived.
- Build: `<figure>` with caption and credit, width/height, lazy loading below the hero,
  and Open Graph/Twitter image tags. Only declared images are copied to `dist/`.
- Check and build share one validator. Undeclared images in an article are errors;
  unused files under `images/` are warnings, because the job cannot delete files.
- Only `add-image` loads `sharp`. `check` and `build` read WebP headers themselves, so a
  problem with that native module costs an image, not the day's article or the site.

## Tasks

1. Extract `scripts/download.mjs` from `fetch-source.mjs`; behavior unchanged.
2. `scripts/images.mjs`: validation, license links, WebP size, figure HTML; unit tests.
3. `scripts/add-image.mjs` with the `sharp` dependency; tests on generated images.
4. Build, styles and check integration; end-to-end test in a temporary project copy.
5. Text of the `CLAUDE.md` and `.claude/settings.json` changes, for the owner to apply.
