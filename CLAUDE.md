@AGENTS.md

# Database safety

- The Postgres/Neon database behind `.env.local` / `.env.production.local` holds live club and player data. Never run anything that writes to it: no `prisma migrate`, `prisma db push`, `prisma db seed`, seed scripts, or ad-hoc SQL. Remote DB changes (including schema migrations) are done manually by the user.
- Tests run only against a disposable local SQLite file (`file:./test.db`, created by `npm test`). `vitest.setup.ts` wipes every table before each test and refuses to run on anything else; do not weaken that guard or point `TEST_DATABASE_URL` at a remote database.
- Write migrations as files if needed, but leave applying them to the user. Never set `ALLOW_REMOTE_DB_WRITE`.
- Do not read `.env*` files.

