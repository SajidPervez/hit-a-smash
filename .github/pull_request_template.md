## What and why

<!-- One or two sentences: the problem and how this solves it. -->

## Testing

<!-- What you ran and saw: test names, commands with output, screenshots for UI changes. -->

## Risk

<!-- Low / Medium / High, and why. High: auth, membership checks, emails, schema changes, anything touching the live database. -->

## How to revert

<!-- e.g. "Revert this PR; no migration involved" or the exact rollback steps if a schema change is included. -->

## Checklist

- [ ] CI is green (`gh pr checks`)
- [ ] `/code-review` and `/security-review` run locally, every finding fixed or dismissed with a reason
- [ ] Schema changes are written as migration files only; applying them stays manual
