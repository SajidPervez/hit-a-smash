import { requestOrigin } from "@/server/auth/oauthService";

/**
 * Every URL below is derived from the origin the caller is actually talking to
 * (same approach as the Google sign-in redirect URI): the app is served from
 * more than one host, and an MCP client validates that the metadata it fetches
 * names the very URL it connected to.
 */
export function originOf(request: Request): string {
  return requestOrigin(request).replace(/\/$/, "");
}

/** Same origin rules as originOf, for server components (headers only). */
export function originFromHeaders(headers: Headers): string {
  const host =
    headers.get("x-forwarded-host")?.split(",")[0]?.trim() ??
    headers.get("host") ??
    "localhost:3000";
  const forwardedProto = headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim();
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  return `${forwardedProto ?? (isLocal ? "http" : "https")}://${host}`;
}

/** The MCP endpoint — the OAuth "resource" a token is issued for. */
export function mcpResourceUrl(origin: string): string {
  return `${origin}/mcp`;
}

export function protectedResourceMetadataUrl(origin: string): string {
  return `${origin}/.well-known/oauth-protected-resource/mcp`;
}

export function authorizationServerUrls(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    revocation_endpoint: `${origin}/api/oauth/revoke`,
  };
}

/** Trailing-slash-insensitive comparison of two resource identifiers. */
export function sameResource(a: string, b: string): boolean {
  return a.replace(/\/$/, "") === b.replace(/\/$/, "");
}

/** CORS for the machine-facing endpoints. They use bearer tokens, never
 * cookies, so allowing any origin exposes nothing a cross-site page could
 * ride on. Browser-based MCP clients need it for discovery and the token call. */
export const CORS_HEADERS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers":
    "authorization, content-type, mcp-protocol-version, mcp-session-id, accept, last-event-id",
  "access-control-expose-headers": "www-authenticate, mcp-session-id",
  "access-control-max-age": "86400",
};

export function corsPreflight(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export function withCors(response: Response): Response {
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    response.headers.set(key, value);
  }
  return response;
}
