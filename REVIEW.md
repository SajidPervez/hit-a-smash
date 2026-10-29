# REVIEW.md

Instructions for any reviewer of a PR in this repo: `/code-review`, `/security-review`, a fresh-context subagent, or a human. `CLAUDE.md` describes the project; this file says what matters when reviewing it.

## What failure looks like here

- **Live data is touched.** The Neon database behind `.env.local` holds real club and player data. Any change that could write to it outside the app's normal request path (scripts, seeds, migrations applied automatically, tests pointed at a remote URL) is Important.
- **Authorization gaps.** A route or server function that acts on a club, tournament, match or membership without checking the caller is a member (or admin) of that club. Check every new or changed file under `src/app/api/` and `src/server/` for the membership check, not just the route that looks sensitive. Read paths count too, not just writes (see `src/app/api/memberOnlyReads.test.ts`).
- **Account takeover.** Signup, login, password reset and invite-link flows: pre-hijacking, unverified email reuse, tokens that don't expire or can be replayed.
- **Bulk email.** Anything that sends mail to many players must respect pacing and retry on rate limits (`EMAIL_SEND_INTERVAL_MS`) and must not send to people outside the club.
- **Schema changes without a safe path.** A Prisma schema change needs a migration file, and applying it stays manual. Flag any script, hook or CI step that runs `prisma migrate`, `db push` or `db seed` against a non-SQLite URL.

## Rules for findings

- Review against the Security Policy in `AGENTS.md`. Code that breaks one of its numbered requirements is Important unless the PR documents the exception.
- Cite a file and line for every finding. Don't infer a bug from a name.
- Tag each finding **Important**, **Nit** or **Pre-existing**. Don't blame the author for code that was already there.
- Cap nits at three. Skip formatting and style that ESLint already enforces.
- Report each bug class once and say where else it occurs, rather than repeating it per instance.
- Start the summary with a count (`2 Important, 1 Nit`). If nothing needs fixing, say that plainly.
- Don't re-report a finding that was already raised and resolved on this PR.

## Skip

- `src/generated/**`, `package-lock.json`, `*.tsbuildinfo`
- `design_handoff_*/`, `images/`, `public/`, `docs/*.png`
- `.claude/worktrees/**`

## Tests

- New behavior in `src/server/**` or `src/app/api/**` needs a test beside it (`*.test.ts`). Tests run against the disposable SQLite file; `vitest.setup.ts` wipes every table before each test and refuses other databases. Flag anything that weakens that guard.

## Humans still decide

Whether a feature should exist, scope, and anything touching auth, membership, email sending or the schema. A green AI review does not replace the author reading the diff for those.
