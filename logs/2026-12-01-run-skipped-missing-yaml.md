# Run log — 2026-12-01 (no article published)

- Local date: 2026-12-01. No post exists for today; latest indexed post is 2026-11-28 (index and `posts/2026/11/` agree).
- `npm run seed` failed: `ERR_MODULE_NOT_FOUND: Cannot find package 'yaml'` imported from `scripts/seed.mjs`. No seed file was saved, so there is no assigned category/region or leads.
- `npm run check` fails with the same missing `yaml` package (`scripts/check.mjs`).
- Installing dependencies is forbidden by the operating contract, so neither failure could be fixed here.

## Decision

The seed failure alone has a fallback (pick the least-used category/region by hand). But `npm run check` can't run, and the contract forbids committing while it fails. A post published now could not be validated or committed. I chose to publish nothing rather than ship an unchecked article.

- Candidates considered: none (stopped before topic discovery).
- Research performed: none.
- Final path: none. Skip reason: missing `yaml` dependency breaks both the seed and the check scripts.
- No commit was made, because the check fails. This log and the untracked `logs/claude-20261201-040004.log` are left uncommitted.

## Outstanding
- Someone needs to run `npm install` (restoring `node_modules/yaml`) before the next run.
