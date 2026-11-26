@AGENTS.md

# Commands

Run these before opening a PR and show the output; don't claim a change works without it. CI (`.github/workflows/ci.yml`) runs the same checks.

- `npm run lint`
- `npx next typegen && npx tsc --noEmit` (type check; `typegen` generates `LayoutProps` and the image module types)
- `npm test` (vitest against disposable SQLite)
- `npm run build`

# Review process

- Before opening a PR, run `/code-review` and `/security-review` (or a fresh-context subagent review). Fix each finding or dismiss it with a reason.
- `REVIEW.md` says what reviewers should focus on and what to skip. When a review comment repeats, add a line there or a lint rule instead of fixing it again by hand.
- Fill in the PR template: Testing, Risk, How to revert.
- Merge only when CI is green (`gh pr checks --watch`). GitHub can't enforce this on a free private repo.

# Database safety

- The Postgres/Neon database behind `.env.local` / `.env.production.local` holds live club and player data. Never run anything that writes to it: no `prisma migrate`, `prisma db push`, `prisma db seed`, seed scripts, or ad-hoc SQL. Remote DB changes (including schema migrations) are done manually by the user.
- Tests run only against a disposable local SQLite file (`file:./test.db`, created by `npm test`). `vitest.setup.ts` wipes every table before each test and refuses to run on anything else; do not weaken that guard or point `TEST_DATABASE_URL` at a remote database.
- Write migrations as files if needed, but leave applying them to the user. Never set `ALLOW_REMOTE_DB_WRITE`.
- Do not read `.env*` files.

