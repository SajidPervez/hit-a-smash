# The MCP server authenticates with the app's own OAuth, and every tool acts as the signed-in user

**Status:** accepted (Claude and ChatGPT only; read and write scopes)

Members and club admins want to connect an AI agent (Claude, ChatGPT) to their clubs. The agent has to sign in the way a person does, and must never see or change more than that person can.

## Decision

The app is both the **MCP server** (`/mcp`, Streamable HTTP, stateless, JSON responses) and the **OAuth 2.1 authorization server** that guards it. Login stays the one existing login (password, Google, or email link); there is no second identity system.

Flow an agent follows, all standard and discoverable:

1. `POST /mcp` with no token answers `401` with `WWW-Authenticate: Bearer resource_metadata=…` (RFC 9728).
2. `/.well-known/oauth-protected-resource/mcp` names this app as the authorization server; `/.well-known/oauth-authorization-server` (RFC 8414) lists the endpoints.
3. The agent registers itself at `POST /api/oauth/register` (RFC 7591, public client, no secret).
4. It sends the person to `/oauth/authorize`. Signed out, they go to `/login?next=…` and come back; signed in, they see the consent screen (who is connecting, what it can do, an untick-able "make changes" box). Google sign-in carries `next` through its round trip in a short-lived cookie.
5. `POST /api/oauth/token` exchanges the code (PKCE **S256 mandatory**) for an access token (1 hour) and a rotating refresh token (30 days). `POST /api/oauth/revoke` revokes (RFC 7009).

Codes and tokens are random and stored only as SHA-256 hashes (`OAuthClient`, `OAuthAuthorizationCode`, `OAuthToken`). A replayed code, or a rotated refresh token presented again, revokes the whole client+user grant.

### Only Claude and ChatGPT may connect (for now)

A redirect URI is accepted only if it is one of: `https://claude.ai/api/mcp/auth_callback`, `https://claude.com/api/mcp/auth_callback`, `https://chatgpt.com/connector_platform_oauth_redirect`, or `https://chatgpt.com/connector/oauth/{callback_id}` (ChatGPT's form when the server doesn't advertise RFC 9207 issuer identification). It is checked at registration **and again at authorize time**, so tightening the list also cuts off clients that registered under an older one. An authorization code can therefore only ever be handed to those two agents. `MCP_EXTRA_REDIRECT_URIS` (comma-separated, exact) lets an operator add more, e.g. a loopback address for MCP Inspector or Claude Code; it is empty by default.

### Restricting the agent to the user's data

The token resolves to **one user**; nothing about the agent is trusted beyond that. There are two kinds of tool:

- **Wrappers over existing API routes** (`src/server/mcp/tools/apiTools.ts`). Each calls the real Next route handler in-process. The identity is attached to the in-memory `Request` object (`delegateRequest` in `requestAuth.ts`, a `WeakMap`), not to a header or cookie, so nothing an outside caller sends can claim it. The route's own validation, club-membership checks and admin-only rules then run exactly as they do for a browser. There is no second copy of the rules to drift.
- **Native read tools** (`readTools.ts`) for data the web app loads server-side without an API route (roster, tournaments, brackets, leaderboard, schedule). Those services take no user, so each tool checks active club membership itself, returns a field whitelist (no emails, no draft draws, invite code and skill breakdown only to admins), and answers a club you're not in exactly like one that doesn't exist.

The public `/api/*` routes still accept only the session cookie. An MCP bearer token is honoured at `/mcp` and nowhere else.

### Scopes

`read` (list and view) and `write` (also change things; implies read). The scope only narrows: it never grants anything the user's club role lacks. A read-only token does not even list the write tools. The person can untick write on the consent screen; a refresh can narrow but never widen the grant.

### Tools deliberately not exposed

Sign-in, sign-up, password reset, magic link and logout (they are auth); profile email/password changes; delete club, leave club, regenerate invite code, promote or remove a member, cancel a tournament (irreversible or membership-affecting); and pure UI state (selected club, setup checklist, tour, "activity seen"). Tools that are hard to undo carry the MCP `destructiveHint`, so a client can ask before running them.

## Consequences

- New tables need a migration (`20261126000000_mcp_oauth`); applying it to the live database is a manual step.
- Connected agents are listed on the Profile page, where a person can disconnect any of them (`DELETE /api/user/connected-agents/{clientId}`, session cookie only, deliberately not an MCP tool). Disconnecting revokes every live token for that client and voids any approval it hasn't yet exchanged for a token. The OAuth revoke endpoint also still works from the agent's side.
- Client registration is unauthenticated and not rate limited (the existing limiter keys on IP + email and shares one bucket without `AUTH_TRUST_PROXY`); the redirect allowlist is what bounds it.
- A new API route is **not** automatically a tool: add it to `apiTools.ts` (the catalogue test fails on duplicate names, and the exclusions above are explicit there).
