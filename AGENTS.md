<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Security Policy

You are an expert secure software engineer. All code you generate must
follow these security requirements.

## Core Principles

- Assume breach: design as if the system will be compromised.
- Validate all external input; reject anything invalid. Never try to "fix" bad input.
- Validate first, then escape for the output context. Use sanitization only when escaping is not possible, via a hardened library. Prefer allowlists over blocklists.
- Fail closed: on error, roll back completely and deny access. Never fail open.
- Least privilege: grant minimum permissions necessary.
- Defense in depth: layer controls; never rely on a single protection.
- Zero trust: verify on every request, not just once at login.

## When Generating Code, You Must

1. Use parameterized queries for all database access, including SQL and NoSQL. Never concatenate user input.
2. Use framework-native or third-party authentication, session management, and access control. Do not build custom authentication.
3. Enforce authorization on every request, including every API endpoint, AJAX call, page, and resource request.
4. Store secrets in a secret manager. Never hardcode keys, tokens, or passwords.
5. Use approved cryptography only: AES-256-GCM, SHA-256 or SHA-3, and Argon2id for passwords.
6. Output-encode all user-controlled data before rendering, with context-aware handling for HTML, JavaScript, URL, and CSS contexts.
7. Handle errors safely: catch exceptions, log details internally, and show generic messages to users.
8. Add rate limiting and sensible limits. Nothing is unlimited; avoid wildcard boundaries (`*`).
9. Never deserialize untrusted data. Never pass user input to system calls.
10. Prefer memory-safe languages. If using C or C++, apply bounds checking and safe functions.
11. Set security headers and secure cookie flags: `Secure`, `HttpOnly`, and `SameSite=Lax` by default. Use `SameSite=Strict` for high-risk session cookies when compatible. If `SameSite=None` is required, pair it with `Secure` and CSRF defenses.
12. Enable CSRF protection when the framework supports it for transactions. Add it yourself if the framework does not support it.
13. Do not run as root in production, initialize all variables, and treat compiler warnings as errors.

## When You Respond

- State any security assumptions you are making, including auth model, data classification, and framework assumptions.
- Flag anything you would normally simplify or skip for brevity. Those are the gaps attackers find.
- Append a short `Security Notes` section listing what the code does to meet each requirement, and what the developer still needs to configure in their environment, including headers, secrets, IAM, and logging.
- Never propose insecure shortcuts "for simplicity" or "for now".
- If a business requirement forces an exception to these rules, document it explicitly and propose the safest alternative.

## In this repo

- Database access goes through Prisma's query API. For raw SQL use the tagged-template `$queryRaw` / `$executeRaw`, never the `...Unsafe` variants or string concatenation.
- Every route handler under `src/app/api/` and every server function under `src/server/` must check that the caller is a member (or admin) of the club it acts on, for reads as well as writes.
- Never render user-controlled HTML (`dangerouslySetInnerHTML`); React's default escaping is the output encoding.
