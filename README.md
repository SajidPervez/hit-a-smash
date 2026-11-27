This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Email notifications (Resend)

New signups and in-app feedback submissions are emailed to the address in
`NOTIFY_EMAIL` through the [Resend](https://resend.com) HTTP API — no SDK
involved. Set these env vars on your host (they are optional locally; when
missing, emails are skipped silently and nothing else changes):

| Variable         | Purpose                                                       |
| ---------------- | ------------------------------------------------------------- |
| `RESEND_API_KEY` | Resend API key (`re_...`).                                    |
| `MAIL_FROM`      | Verified sender, e.g. `Hit a smash <noreply@yourdomain.com>`. |
| `NOTIFY_EMAIL`   | Recipient for signup and feedback notifications; when unset, those notifications are skipped. |

Feedback submissions are also persisted in the `Feedback` table (with an
optional page snapshot) for later lookup.

## MCP server (connect Claude or ChatGPT)

The app exposes an [MCP](https://modelcontextprotocol.io) server at
`https://<your-host>/mcp`. Add that URL as a custom connector in Claude or
ChatGPT: the agent registers itself, sends you through the normal login and a
consent screen, and then acts **as you** — it sees and can change only what your
account can in your clubs, with your role (member or admin) in each. Design and
security notes are in `docs/adr/0006-mcp-server-with-first-party-oauth.md`.

| Variable                   | Purpose                                                                                           |
| -------------------------- | ------------------------------------------------------------------------------------------------- |
| `MCP_EXTRA_REDIRECT_URIS`  | Optional, comma-separated exact redirect URIs to allow besides Claude and ChatGPT (e.g. a local MCP Inspector or Claude Code loopback address). Empty by default. |

Requires the `mcp_oauth` migration (`prisma/migrations/20261126000000_mcp_oauth`).

## Database migrations

`prisma/migrations` holds the Postgres migrations used by the deployed
database (Neon). After adding a migration, apply it before deploying:

```bash
npx prisma migrate deploy
```

Local SQLite development (`DATABASE_URL=file:./dev.db`) uses
`prisma/schema.sqlite.prisma` and is kept in sync with `npm run db:sqlite:push`.
Keep the two schemas aligned when adding models.

## Security scanning (Semgrep)

Every pull request, every push to `main` and a weekly schedule run
[Semgrep](https://semgrep.dev) static analysis
(`.github/workflows/semgrep.yml`). The job fails on any finding. Run the same
scan locally before opening a PR (requires the Semgrep CLI, e.g.
`brew install semgrep`):

```bash
npm run semgrep
```

The rule packs are listed in the `semgrep` script in `package.json`; skipped
paths are in `.semgrepignore`. The scan runs entirely on your machine or the CI
runner, with metrics off and no Semgrep account. For a false positive, add
`// nosemgrep: <rule-id>` on that line with a comment saying why. Once the repo
is public, findings also appear under the GitHub Security tab.
