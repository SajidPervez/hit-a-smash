import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { PublicUser } from "@/server/auth/authService";
import {
  formatScope,
  parseRequestedScope,
  parseStoredScope,
  normalizeScopes,
  type McpScope,
} from "./scopes";
import { sameResource } from "./urls";

/**
 * The app's own OAuth 2.1 authorization server for MCP clients (Claude,
 * ChatGPT, ...). The person signs in with the usual login (password, Google or
 * magic link) and approves the client on a consent screen; the client then
 * holds a token that acts as *that user* and nothing more.
 *
 * Public clients only: PKCE (S256) is mandatory, there are no client secrets.
 * Codes and tokens are random and stored only as SHA-256 hashes.
 */

export const AUTH_CODE_TTL_MS = 5 * 60 * 1000;
export const ACCESS_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days, like a login session

const MAX_REDIRECT_URIS = 10;
const MAX_CLIENT_NAME_LENGTH = 100;

export type OAuthErrorCode =
  | "invalid_request"
  | "invalid_client"
  | "invalid_grant"
  | "invalid_scope"
  | "unsupported_grant_type"
  | "invalid_redirect_uri"
  | "invalid_client_metadata";

export class OAuthError extends Error {
  constructor(
    readonly code: OAuthErrorCode,
    description: string,
    readonly status = 400,
  ) {
    super(description);
    this.name = "OAuthError";
  }
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function randomToken(): string {
  return randomBytes(32).toString("base64url");
}

// ---------------------------------------------------------------------------
// Redirect URIs
// ---------------------------------------------------------------------------

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Only these agents may connect for now. A redirect URI outside this list can
 * neither be registered nor authorized, so an authorization code can only ever
 * be handed to Claude or ChatGPT.
 *
 * - Claude: the connector callback (Anthropic says it may move to claude.com).
 * - ChatGPT: the fixed connector redirect, plus the per-connector
 *   /connector/oauth/{callback_id} form it falls back to when the
 *   authorization server doesn't advertise RFC 9207 issuer identification.
 */
const ALLOWED_REDIRECT_URIS: readonly string[] = [
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
  "https://chatgpt.com/connector_platform_oauth_redirect",
];
const CHATGPT_CALLBACK_PREFIX = "https://chatgpt.com/connector/oauth/";
const CHATGPT_CALLBACK_ID = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * Extra exact redirect URIs an operator opts into, comma-separated in
 * MCP_EXTRA_REDIRECT_URIS (e.g. a Claude Code / MCP Inspector loopback address
 * while testing). Empty by default.
 */
function extraRedirectUris(): string[] {
  return (process.env.MCP_EXTRA_REDIRECT_URIS ?? "")
    .split(/[\s,]+/)
    .filter(Boolean);
}

export function isAllowedRedirectUri(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.hash || url.username || url.password) return false;
  if (ALLOWED_REDIRECT_URIS.includes(raw)) return true;
  if (
    raw.startsWith(CHATGPT_CALLBACK_PREFIX) &&
    CHATGPT_CALLBACK_ID.test(raw.slice(CHATGPT_CALLBACK_PREFIX.length))
  ) {
    return true;
  }
  return extraRedirectUris().some((extra) => redirectUriMatches(extra, raw));
}

/** Exact match, except a loopback redirect may use any port (RFC 8252 §7.3). */
export function redirectUriMatches(registered: string, requested: string) {
  if (registered === requested) return true;
  try {
    const a = new URL(registered);
    const b = new URL(requested);
    return (
      a.protocol === "http:" &&
      b.protocol === "http:" &&
      LOOPBACK_HOSTS.has(a.hostname) &&
      a.hostname === b.hostname &&
      a.pathname === b.pathname &&
      a.search === b.search
    );
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Clients (RFC 7591 dynamic registration)
// ---------------------------------------------------------------------------

export type OAuthClientInfo = {
  clientId: string;
  clientName: string;
  redirectUris: string[];
  createdAt: Date;
};

export async function registerClient(input: {
  clientName?: unknown;
  redirectUris?: unknown;
}): Promise<OAuthClientInfo> {
  const uris = input.redirectUris;
  if (
    !Array.isArray(uris) ||
    uris.length === 0 ||
    uris.length > MAX_REDIRECT_URIS ||
    !uris.every((uri) => typeof uri === "string")
  ) {
    throw new OAuthError(
      "invalid_redirect_uri",
      `redirect_uris must be a list of 1-${MAX_REDIRECT_URIS} URIs`,
    );
  }
  const redirectUris = [...new Set(uris as string[])];
  for (const uri of redirectUris) {
    if (!isAllowedRedirectUri(uri)) {
      throw new OAuthError(
        "invalid_redirect_uri",
        `redirect URI not allowed: ${uri}`,
      );
    }
  }

  const rawName =
    typeof input.clientName === "string" ? input.clientName.trim() : "";
  const clientName = (rawName || "MCP client").slice(0, MAX_CLIENT_NAME_LENGTH);

  const row = await prisma.oAuthClient.create({
    data: {
      clientId: `mcp_${randomBytes(16).toString("hex")}`,
      clientName,
      redirectUris: JSON.stringify(redirectUris),
    },
  });
  return toClientInfo(row);
}

function toClientInfo(row: {
  clientId: string;
  clientName: string;
  redirectUris: string;
  createdAt: Date;
}): OAuthClientInfo {
  return {
    clientId: row.clientId,
    clientName: row.clientName,
    redirectUris: JSON.parse(row.redirectUris) as string[],
    createdAt: row.createdAt,
  };
}

export async function getClient(
  clientId: string | null | undefined,
): Promise<OAuthClientInfo | null> {
  if (!clientId) return null;
  const row = await prisma.oAuthClient.findUnique({ where: { clientId } });
  return row ? toClientInfo(row) : null;
}

// ---------------------------------------------------------------------------
// Authorization request
// ---------------------------------------------------------------------------

export type AuthorizationRequest = {
  client: OAuthClientInfo;
  redirectUri: string;
  scopes: McpScope[];
  state: string | null;
  codeChallenge: string;
  resource: string | null;
};

export type AuthorizationRequestResult =
  | { ok: true; request: AuthorizationRequest }
  // The client or redirect URI can't be trusted, so there is nowhere safe to
  // send the error: show it to the person instead.
  | { ok: false; redirectable: false; message: string }
  // The redirect URI is registered, so the error goes back to the client.
  | {
      ok: false;
      redirectable: true;
      redirectUri: string;
      state: string | null;
      error: OAuthErrorCode | "unsupported_response_type";
      description: string;
    };

const PKCE_CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const PKCE_VERIFIER = /^[A-Za-z0-9\-._~]{43,128}$/;

export async function parseAuthorizationRequest(
  get: (name: string) => string | null | undefined,
  expectedResource: string,
): Promise<AuthorizationRequestResult> {
  const client = await getClient(get("client_id"));
  if (!client) {
    return {
      ok: false,
      redirectable: false,
      message: "This sign-in link is from an app we don't recognise.",
    };
  }
  const requestedRedirect = get("redirect_uri");
  // Registered AND still on the allowlist: tightening the list also cuts off
  // clients that registered under an older, looser one.
  const redirectUri =
    requestedRedirect &&
    isAllowedRedirectUri(requestedRedirect) &&
    client.redirectUris.some((registered) =>
      redirectUriMatches(registered, requestedRedirect),
    )
      ? requestedRedirect
      : null;
  if (!redirectUri) {
    return {
      ok: false,
      redirectable: false,
      message: "This sign-in link has a redirect address the app didn't register.",
    };
  }

  const state = get("state") ?? null;
  const fail = (
    error: OAuthErrorCode | "unsupported_response_type",
    description: string,
  ): AuthorizationRequestResult => ({
    ok: false,
    redirectable: true,
    redirectUri,
    state,
    error,
    description,
  });

  if (get("response_type") !== "code") {
    return fail("unsupported_response_type", "response_type must be 'code'");
  }
  const codeChallenge = get("code_challenge");
  if (!codeChallenge || !PKCE_CHALLENGE.test(codeChallenge)) {
    return fail("invalid_request", "A PKCE code_challenge is required");
  }
  if (get("code_challenge_method") !== "S256") {
    return fail("invalid_request", "code_challenge_method must be S256");
  }
  const scopes = parseRequestedScope(get("scope"));
  if (!scopes) {
    return fail("invalid_scope", "None of the requested scopes are supported");
  }
  const resource = get("resource") ?? null;
  if (resource && !sameResource(resource, expectedResource)) {
    return fail("invalid_request", "resource doesn't match this server");
  }

  return {
    ok: true,
    request: { client, redirectUri, scopes, state, codeChallenge, resource },
  };
}

/** Where to send the browser after the person decides. */
export function buildClientRedirect(
  redirectUri: string,
  params: Record<string, string | null | undefined>,
): string {
  const url = new URL(redirectUri);
  for (const [key, value] of Object.entries(params)) {
    if (value != null) url.searchParams.set(key, value);
  }
  return url.toString();
}

export async function issueAuthorizationCode(input: {
  request: AuthorizationRequest;
  userId: string;
  grantedScopes: McpScope[];
}): Promise<string> {
  const code = randomToken();
  const client = await prisma.oAuthClient.findUniqueOrThrow({
    where: { clientId: input.request.client.clientId },
  });
  await prisma.oAuthAuthorizationCode.create({
    data: {
      codeHash: sha256(code),
      clientId: client.id,
      userId: input.userId,
      redirectUri: input.request.redirectUri,
      codeChallenge: input.request.codeChallenge,
      scope: formatScope(input.grantedScopes),
      resource: input.request.resource,
      expiresAt: new Date(Date.now() + AUTH_CODE_TTL_MS),
    },
  });
  // Housekeeping: spent and expired codes are useless after a day.
  await prisma.oAuthAuthorizationCode.deleteMany({
    where: { expiresAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
  });
  return code;
}

// ---------------------------------------------------------------------------
// Token endpoint
// ---------------------------------------------------------------------------

export type TokenResponse = {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
};

async function mintTokens(input: {
  clientRowId: string;
  userId: string;
  scopes: McpScope[];
  resource: string | null;
}): Promise<TokenResponse> {
  const accessToken = randomToken();
  const refreshToken = randomToken();
  const now = Date.now();
  await prisma.oAuthToken.create({
    data: {
      accessTokenHash: sha256(accessToken),
      refreshTokenHash: sha256(refreshToken),
      clientId: input.clientRowId,
      userId: input.userId,
      scope: formatScope(input.scopes),
      resource: input.resource,
      accessExpiresAt: new Date(now + ACCESS_TOKEN_TTL_MS),
      refreshExpiresAt: new Date(now + REFRESH_TOKEN_TTL_MS),
    },
  });
  await prisma.oAuthToken.deleteMany({
    where: { refreshExpiresAt: { lt: new Date(now - 24 * 60 * 60 * 1000) } },
  });
  return {
    access_token: accessToken,
    token_type: "Bearer",
    expires_in: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
    refresh_token: refreshToken,
    scope: formatScope(input.scopes),
  };
}

async function revokeGrant(userId: string, clientRowId: string) {
  await prisma.oAuthToken.updateMany({
    where: { userId, clientId: clientRowId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

function pkceMatches(verifier: string, challenge: string): boolean {
  if (!PKCE_VERIFIER.test(verifier)) return false;
  const computed = createHash("sha256").update(verifier).digest("base64url");
  const a = Buffer.from(computed);
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function exchangeAuthorizationCode(input: {
  code: string | null;
  clientId: string | null;
  redirectUri: string | null;
  codeVerifier: string | null;
  resource: string | null;
  expectedResource: string;
}): Promise<TokenResponse> {
  if (!input.code || !input.clientId || !input.redirectUri || !input.codeVerifier) {
    throw new OAuthError(
      "invalid_request",
      "code, client_id, redirect_uri and code_verifier are required",
    );
  }
  const client = await prisma.oAuthClient.findUnique({
    where: { clientId: input.clientId },
  });
  if (!client) throw new OAuthError("invalid_client", "Unknown client", 401);

  const row = await prisma.oAuthAuthorizationCode.findUnique({
    where: { codeHash: sha256(input.code) },
  });
  if (!row || row.clientId !== client.id) {
    throw new OAuthError("invalid_grant", "Invalid authorization code");
  }
  if (row.usedAt) {
    // A replayed code means it leaked: cut off what it already produced.
    await revokeGrant(row.userId, client.id);
    throw new OAuthError("invalid_grant", "Authorization code already used");
  }
  if (row.expiresAt < new Date()) {
    throw new OAuthError("invalid_grant", "Authorization code expired");
  }
  if (row.redirectUri !== input.redirectUri) {
    throw new OAuthError("invalid_grant", "redirect_uri doesn't match");
  }
  if (!pkceMatches(input.codeVerifier, row.codeChallenge)) {
    throw new OAuthError("invalid_grant", "PKCE verification failed");
  }
  const resource = input.resource ?? row.resource;
  if (
    resource &&
    (!sameResource(resource, input.expectedResource) ||
      (row.resource && !sameResource(row.resource, resource)))
  ) {
    throw new OAuthError("invalid_request", "resource doesn't match this server");
  }

  // Single use, even under concurrent exchanges.
  const claimed = await prisma.oAuthAuthorizationCode.updateMany({
    where: { id: row.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (claimed.count !== 1) {
    await revokeGrant(row.userId, client.id);
    throw new OAuthError("invalid_grant", "Authorization code already used");
  }

  return mintTokens({
    clientRowId: client.id,
    userId: row.userId,
    scopes: parseStoredScope(row.scope),
    resource: row.resource,
  });
}

export async function refreshAccessToken(input: {
  refreshToken: string | null;
  clientId: string | null;
  scope: string | null;
}): Promise<TokenResponse> {
  if (!input.refreshToken || !input.clientId) {
    throw new OAuthError(
      "invalid_request",
      "refresh_token and client_id are required",
    );
  }
  const client = await prisma.oAuthClient.findUnique({
    where: { clientId: input.clientId },
  });
  if (!client) throw new OAuthError("invalid_client", "Unknown client", 401);

  const row = await prisma.oAuthToken.findUnique({
    where: { refreshTokenHash: sha256(input.refreshToken) },
  });
  if (!row || row.clientId !== client.id) {
    throw new OAuthError("invalid_grant", "Invalid refresh token");
  }
  if (row.revokedAt) {
    // Already rotated or revoked and now presented again: treat as theft.
    await revokeGrant(row.userId, client.id);
    throw new OAuthError("invalid_grant", "Refresh token is no longer valid");
  }
  if (row.refreshExpiresAt < new Date()) {
    throw new OAuthError("invalid_grant", "Refresh token expired");
  }

  // A refresh may narrow the grant but never widen it.
  const granted = parseStoredScope(row.scope);
  let scopes = granted;
  if (input.scope) {
    const requested = parseRequestedScope(input.scope);
    if (!requested || !requested.every((s) => granted.includes(s))) {
      throw new OAuthError(
        "invalid_scope",
        "Requested scope exceeds the original grant",
      );
    }
    scopes = normalizeScopes(requested);
  }

  const rotated = await prisma.oAuthToken.updateMany({
    where: { id: row.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (rotated.count !== 1) {
    await revokeGrant(row.userId, client.id);
    throw new OAuthError("invalid_grant", "Refresh token is no longer valid");
  }

  return mintTokens({
    clientRowId: client.id,
    userId: row.userId,
    scopes,
    resource: row.resource,
  });
}

/** RFC 7009. Unknown tokens are not an error: the caller learns nothing. */
export async function revokeToken(input: {
  token: string | null;
  clientId: string | null;
}): Promise<void> {
  if (!input.token) return;
  const hash = sha256(input.token);
  const row = await prisma.oAuthToken.findFirst({
    where: { OR: [{ accessTokenHash: hash }, { refreshTokenHash: hash }] },
    include: { client: true },
  });
  if (!row) return;
  if (input.clientId && row.client.clientId !== input.clientId) return;
  await prisma.oAuthToken.update({
    where: { id: row.id },
    data: { revokedAt: row.revokedAt ?? new Date() },
  });
}

// ---------------------------------------------------------------------------
// Resource server side
// ---------------------------------------------------------------------------

export type VerifiedAccessToken = {
  user: PublicUser;
  scopes: McpScope[];
  clientId: string;
};

/**
 * Resolves a bearer token to the user it acts as, or null. The token must be
 * live, unrevoked, and (when it was bound to a resource) issued for this
 * server's MCP URL, so a token minted for a different origin is refused.
 */
export async function verifyAccessToken(
  token: string,
  expectedResource: string,
): Promise<VerifiedAccessToken | null> {
  const row = await prisma.oAuthToken.findUnique({
    where: { accessTokenHash: sha256(token) },
    include: { user: true, client: true },
  });
  if (!row || row.revokedAt || row.accessExpiresAt < new Date()) return null;
  if (row.resource && !sameResource(row.resource, expectedResource)) return null;

  return {
    user: {
      id: row.user.id,
      email: row.user.email,
      name: row.user.name,
      activeClubId: row.user.activeClubId,
    },
    scopes: parseStoredScope(row.scope),
    clientId: row.client.clientId,
  };
}
