import { describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { signUpAndLogin } from "@/test/requestHelpers";
import {
  REDIRECT_URI,
  RESOURCE,
  connectAgent,
  pkcePair,
  registerTestClient,
} from "@/test/mcpHelpers";
import {
  OAuthError,
  exchangeAuthorizationCode,
  isAllowedRedirectUri,
  issueAuthorizationCode,
  parseAuthorizationRequest,
  redirectUriMatches,
  refreshAccessToken,
  registerClient,
  revokeToken,
  verifyAccessToken,
} from "./oauth";

async function authorize(
  clientId: string,
  userId: string,
  overrides: Record<string, string> = {},
) {
  const { verifier, challenge } = pkcePair();
  const params: Record<string, string> = {
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    response_type: "code",
    code_challenge: challenge,
    code_challenge_method: "S256",
    ...overrides,
  };
  const parsed = await parseAuthorizationRequest(
    (name) => params[name] ?? null,
    RESOURCE,
  );
  if (!parsed.ok) throw new Error("rejected");
  const code = await issueAuthorizationCode({
    request: parsed.request,
    userId,
    grantedScopes: parsed.request.scopes,
  });
  return { code, verifier };
}

const exchange = (
  clientId: string,
  code: string,
  verifier: string,
  overrides: Partial<Parameters<typeof exchangeAuthorizationCode>[0]> = {},
) =>
  exchangeAuthorizationCode({
    code,
    clientId,
    redirectUri: REDIRECT_URI,
    codeVerifier: verifier,
    resource: null,
    expectedResource: RESOURCE,
    ...overrides,
  });

describe("redirect URI rules", () => {
  it("allows only the Claude and ChatGPT callbacks", () => {
    for (const ok of [
      "https://claude.ai/api/mcp/auth_callback",
      "https://claude.com/api/mcp/auth_callback",
      "https://chatgpt.com/connector_platform_oauth_redirect",
      "https://chatgpt.com/connector/oauth/AbC_123-xyz",
    ]) {
      expect(isAllowedRedirectUri(ok), ok).toBe(true);
    }
    for (const bad of [
      "https://agent.example.com/callback",
      "http://localhost:6274/oauth/callback",
      "cursor://anysphere.cursor/cb",
      "javascript:alert(1)",
      "not a url",
      // look-alikes
      "http://claude.ai/api/mcp/auth_callback",
      "https://claude.ai.evil.com/api/mcp/auth_callback",
      "https://evil.com/claude.ai/api/mcp/auth_callback",
      "https://claude.ai/api/mcp/auth_callback/extra",
      "https://claude.ai/api/mcp/auth_callback?x=1",
      "https://claude.ai/api/mcp/auth_callback#frag",
      "https://user@claude.ai/api/mcp/auth_callback",
      "https://chatgpt.com/connector/oauth/",
      "https://chatgpt.com/connector/oauth/a/b",
      "https://chatgpt.com/connector/oauth/a?x=1",
      "https://chatgpt.com.evil.com/connector_platform_oauth_redirect",
    ]) {
      expect(isAllowedRedirectUri(bad), bad).toBe(false);
    }
  });

  it("lets an operator opt extra URIs in through MCP_EXTRA_REDIRECT_URIS", () => {
    const uri = "http://localhost:6274/oauth/callback";
    expect(isAllowedRedirectUri(uri)).toBe(false);
    vi.stubEnv("MCP_EXTRA_REDIRECT_URIS", `${uri}, https://tool.example.com/cb`);
    try {
      expect(isAllowedRedirectUri(uri)).toBe(true);
      expect(isAllowedRedirectUri("http://localhost:9999/oauth/callback")).toBe(true);
      expect(isAllowedRedirectUri("https://tool.example.com/cb")).toBe(true);
      expect(isAllowedRedirectUri("https://other.example.com/cb")).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("re-checks the allowlist at authorize time, not just at registration", async () => {
    const client = await registerTestClient();
    // A client row saved under an older, looser list.
    await prisma.oAuthClient.update({
      where: { clientId: client.clientId },
      data: { redirectUris: JSON.stringify(["https://old.example.com/cb"]) },
    });
    const { challenge } = pkcePair();
    const result = await parseAuthorizationRequest(
      (name) =>
        ({
          client_id: client.clientId,
          redirect_uri: "https://old.example.com/cb",
          response_type: "code",
          code_challenge: challenge,
          code_challenge_method: "S256",
        })[name] ?? null,
      RESOURCE,
    );
    expect(result).toMatchObject({ ok: false, redirectable: false });
  });

  it("matches exactly, except the port of a loopback redirect", () => {
    expect(redirectUriMatches("https://a.com/cb", "https://a.com/cb")).toBe(true);
    expect(redirectUriMatches("https://a.com/cb", "https://a.com/cb2")).toBe(false);
    expect(redirectUriMatches("https://a.com/cb", "https://a.com/cb?x=1")).toBe(false);
    expect(
      redirectUriMatches("http://localhost:1111/cb", "http://localhost:2222/cb"),
    ).toBe(true);
    expect(
      redirectUriMatches("http://localhost:1111/cb", "http://localhost:2222/other"),
    ).toBe(false);
    expect(
      redirectUriMatches("https://a.com:1/cb", "https://a.com:2/cb"),
    ).toBe(false);
  });
});

describe("registerClient", () => {
  it("registers a public client", async () => {
    const client = await registerClient({
      clientName: "Claude",
      redirectUris: [REDIRECT_URI],
    });
    expect(client.clientId).toMatch(/^mcp_/);
    expect(client.redirectUris).toEqual([REDIRECT_URI]);
  });

  it("rejects missing, empty, oversized and unsafe redirect URIs", async () => {
    for (const redirectUris of [
      undefined,
      [],
      "https://a.com/cb",
      [1],
      ["http://evil.example.com/cb"],
      Array.from({ length: 11 }, (_, i) => `https://a.com/${i}`),
    ]) {
      await expect(
        registerClient({ clientName: "x", redirectUris }),
      ).rejects.toMatchObject({ code: "invalid_redirect_uri" });
    }
  });

  it("falls back to a default name and caps a long one", async () => {
    expect(
      (await registerClient({ redirectUris: [REDIRECT_URI] })).clientName,
    ).toBe("MCP client");
    expect(
      (
        await registerClient({
          clientName: "x".repeat(500),
          redirectUris: [REDIRECT_URI],
        })
      ).clientName,
    ).toHaveLength(100);
  });
});

describe("parseAuthorizationRequest", () => {
  async function parse(overrides: Record<string, string | undefined>) {
    const client = await registerTestClient();
    const { challenge } = pkcePair();
    const params: Record<string, string | undefined> = {
      client_id: client.clientId,
      redirect_uri: REDIRECT_URI,
      response_type: "code",
      code_challenge: challenge,
      code_challenge_method: "S256",
      state: "s1",
      ...overrides,
    };
    return parseAuthorizationRequest((n) => params[n] ?? null, RESOURCE);
  }

  it("never redirects to an unregistered redirect URI or unknown client", async () => {
    expect(await parse({ redirect_uri: "https://evil.example.com/cb" })).toMatchObject({
      ok: false,
      redirectable: false,
    });
    expect(await parse({ client_id: "mcp_nope" })).toMatchObject({
      ok: false,
      redirectable: false,
    });
  });

  it("requires PKCE S256 and errors back to the client", async () => {
    expect(await parse({ code_challenge: undefined })).toMatchObject({
      ok: false,
      redirectable: true,
      error: "invalid_request",
      state: "s1",
    });
    expect(await parse({ code_challenge_method: "plain" })).toMatchObject({
      ok: false,
      error: "invalid_request",
    });
  });

  it("defaults to every scope, drops unknown ones, rejects all-unknown", async () => {
    const all = await parse({});
    expect(all.ok && all.request.scopes).toEqual(["read", "write"]);
    const readOnly = await parse({ scope: "read offline_access" });
    expect(readOnly.ok && readOnly.request.scopes).toEqual(["read"]);
    const writeImpliesRead = await parse({ scope: "write" });
    expect(writeImpliesRead.ok && writeImpliesRead.request.scopes).toEqual([
      "read",
      "write",
    ]);
    expect(await parse({ scope: "admin" })).toMatchObject({
      ok: false,
      error: "invalid_scope",
    });
  });

  it("refuses a resource for some other server", async () => {
    expect(await parse({ resource: "https://other.example.com/mcp" })).toMatchObject({
      ok: false,
      error: "invalid_request",
    });
    expect((await parse({ resource: RESOURCE })).ok).toBe(true);
  });
});

describe("authorization code exchange", () => {
  it("issues tokens that resolve to the user who approved", async () => {
    const { user } = await signUpAndLogin({ name: "Ada" });
    const tokens = await connectAgent(user.id);
    expect(tokens.token_type).toBe("Bearer");
    expect(tokens.scope).toBe("read write");

    const verified = await verifyAccessToken(tokens.access_token, RESOURCE);
    expect(verified?.user.id).toBe(user.id);
    expect(verified?.scopes).toEqual(["read", "write"]);
  });

  it("stores only hashes, never the raw tokens", async () => {
    const { user } = await signUpAndLogin();
    const tokens = await connectAgent(user.id);
    const rows = await prisma.oAuthToken.findMany();
    const dump = JSON.stringify(rows);
    expect(dump).not.toContain(tokens.access_token);
    expect(dump).not.toContain(tokens.refresh_token);
  });

  it("rejects a wrong PKCE verifier", async () => {
    const { user } = await signUpAndLogin();
    const client = await registerTestClient();
    const { code } = await authorize(client.clientId, user.id);
    await expect(
      exchange(client.clientId, code, pkcePair().verifier),
    ).rejects.toMatchObject({ code: "invalid_grant" });
  });

  it("rejects a different redirect_uri or client", async () => {
    const { user } = await signUpAndLogin();
    const client = await registerTestClient();
    const other = await registerTestClient();
    const a = await authorize(client.clientId, user.id);
    await expect(
      exchange(client.clientId, a.code, a.verifier, {
        redirectUri: "https://agent.example.com/other",
      }),
    ).rejects.toMatchObject({ code: "invalid_grant" });
    const b = await authorize(client.clientId, user.id);
    await expect(
      exchange(other.clientId, b.code, b.verifier),
    ).rejects.toMatchObject({ code: "invalid_grant" });
  });

  it("rejects an expired code", async () => {
    const { user } = await signUpAndLogin();
    const client = await registerTestClient();
    const { code, verifier } = await authorize(client.clientId, user.id);
    await prisma.oAuthAuthorizationCode.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await expect(exchange(client.clientId, code, verifier)).rejects.toMatchObject({
      code: "invalid_grant",
    });
  });

  it("is single use, and a replay revokes what the first use issued", async () => {
    const { user } = await signUpAndLogin();
    const client = await registerTestClient();
    const { code, verifier } = await authorize(client.clientId, user.id);
    const first = await exchange(client.clientId, code, verifier);
    expect(await verifyAccessToken(first.access_token, RESOURCE)).not.toBeNull();

    await expect(exchange(client.clientId, code, verifier)).rejects.toMatchObject({
      code: "invalid_grant",
    });
    expect(await verifyAccessToken(first.access_token, RESOURCE)).toBeNull();
  });

  it("refuses a token request naming another server's resource", async () => {
    const { user } = await signUpAndLogin();
    const client = await registerTestClient();
    const { code, verifier } = await authorize(client.clientId, user.id);
    await expect(
      exchange(client.clientId, code, verifier, {
        resource: "https://other.example.com/mcp",
      }),
    ).rejects.toBeInstanceOf(OAuthError);
  });
});

describe("verifyAccessToken", () => {
  it("rejects unknown, expired, revoked and wrong-resource tokens", async () => {
    const { user } = await signUpAndLogin();
    expect(await verifyAccessToken("nope", RESOURCE)).toBeNull();

    // A token that asked to be bound to this server only works here.
    const bound = await connectAgent(user.id, { resource: RESOURCE });
    expect(await verifyAccessToken(bound.access_token, RESOURCE)).not.toBeNull();
    expect(
      await verifyAccessToken(bound.access_token, "https://other.example.com/mcp"),
    ).toBeNull();

    const tokens = await connectAgent(user.id);
    await prisma.oAuthToken.updateMany({
      data: { accessExpiresAt: new Date(Date.now() - 1000) },
    });
    expect(await verifyAccessToken(tokens.access_token, RESOURCE)).toBeNull();
  });

  it("stops working once revoked, from either token", async () => {
    const { user } = await signUpAndLogin();
    const a = await connectAgent(user.id);
    await revokeToken({ token: a.access_token, clientId: a.clientId });
    expect(await verifyAccessToken(a.access_token, RESOURCE)).toBeNull();

    const b = await connectAgent(user.id);
    await revokeToken({ token: b.refresh_token, clientId: null });
    expect(await verifyAccessToken(b.access_token, RESOURCE)).toBeNull();
  });

  it("ignores a revoke from a different client", async () => {
    const { user } = await signUpAndLogin();
    const a = await connectAgent(user.id);
    const other = await registerTestClient();
    await revokeToken({ token: a.access_token, clientId: other.clientId });
    expect(await verifyAccessToken(a.access_token, RESOURCE)).not.toBeNull();
  });

  it("dies with the user's account", async () => {
    const { user } = await signUpAndLogin();
    const tokens = await connectAgent(user.id);
    // Login sessions don't cascade; clear them so the user row can go.
    await prisma.session.deleteMany({ where: { userId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
    expect(await verifyAccessToken(tokens.access_token, RESOURCE)).toBeNull();
  });
});

describe("refresh tokens", () => {
  it("rotates: the new pair works and the old access token is dead", async () => {
    const { user } = await signUpAndLogin();
    const first = await connectAgent(user.id);
    const second = await refreshAccessToken({
      refreshToken: first.refresh_token,
      clientId: first.clientId,
      scope: null,
    });
    expect(second.access_token).not.toBe(first.access_token);
    expect(await verifyAccessToken(second.access_token, RESOURCE)).not.toBeNull();
    expect(await verifyAccessToken(first.access_token, RESOURCE)).toBeNull();
  });

  it("treats reuse of a rotated refresh token as theft and kills the grant", async () => {
    const { user } = await signUpAndLogin();
    const first = await connectAgent(user.id);
    const second = await refreshAccessToken({
      refreshToken: first.refresh_token,
      clientId: first.clientId,
      scope: null,
    });
    await expect(
      refreshAccessToken({
        refreshToken: first.refresh_token,
        clientId: first.clientId,
        scope: null,
      }),
    ).rejects.toMatchObject({ code: "invalid_grant" });
    expect(await verifyAccessToken(second.access_token, RESOURCE)).toBeNull();
  });

  it("can narrow the scope but never widen it", async () => {
    const { user } = await signUpAndLogin();
    const readOnly = await connectAgent(user.id, { scopes: ["read"] });
    await expect(
      refreshAccessToken({
        refreshToken: readOnly.refresh_token,
        clientId: readOnly.clientId,
        scope: "read write",
      }),
    ).rejects.toMatchObject({ code: "invalid_scope" });

    const full = await connectAgent(user.id);
    const narrowed = await refreshAccessToken({
      refreshToken: full.refresh_token,
      clientId: full.clientId,
      scope: "read",
    });
    expect(narrowed.scope).toBe("read");
  });

  it("rejects another client's refresh token and an expired one", async () => {
    const { user } = await signUpAndLogin();
    const tokens = await connectAgent(user.id);
    const other = await registerTestClient();
    await expect(
      refreshAccessToken({
        refreshToken: tokens.refresh_token,
        clientId: other.clientId,
        scope: null,
      }),
    ).rejects.toMatchObject({ code: "invalid_grant" });

    await prisma.oAuthToken.updateMany({
      data: { refreshExpiresAt: new Date(Date.now() - 1000) },
    });
    await expect(
      refreshAccessToken({
        refreshToken: tokens.refresh_token,
        clientId: tokens.clientId,
        scope: null,
      }),
    ).rejects.toMatchObject({ code: "invalid_grant" });
  });
});
