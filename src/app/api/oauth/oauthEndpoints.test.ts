import { describe, expect, it } from "vitest";
import { signUpAndLogin } from "@/test/requestHelpers";
import { SESSION_COOKIE } from "@/server/auth/cookies";
import { REDIRECT_URI, mcpRequest, pkcePair } from "@/test/mcpHelpers";
import { GET as authServerMetadata } from "@/app/.well-known/oauth-authorization-server/route";
import { GET as resourceMetadata } from "@/app/.well-known/oauth-protected-resource/mcp/route";
import { POST as mcp } from "@/app/mcp/route";
import { POST as register } from "./register/route";
import { POST as authorize } from "./authorize/route";
import { POST as token } from "./token/route";
import { POST as revoke } from "./revoke/route";

const ORIGIN = "http://localhost";

const form = (url: string, fields: Record<string, string>, headers = {}) =>
  new Request(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
    body: new URLSearchParams(fields),
  });

async function registerClient(redirectUris: string[] = [REDIRECT_URI]) {
  const response = await register(
    new Request(`${ORIGIN}/api/oauth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ client_name: "Claude", redirect_uris: redirectUris }),
    }),
  );
  return { response, body: await response.json() };
}

function consent(
  clientId: string,
  challenge: string,
  sessionToken: string | undefined,
  extra: Record<string, string> = {},
  headers: Record<string, string> = {},
) {
  return authorize(
    form(
      `${ORIGIN}/api/oauth/authorize`,
      {
        client_id: clientId,
        redirect_uri: REDIRECT_URI,
        response_type: "code",
        code_challenge: challenge,
        code_challenge_method: "S256",
        state: "st4te",
        scope: "read write",
        decision: "approve",
        allow_write: "on",
        ...extra,
      },
      {
        ...(sessionToken ? { cookie: `${SESSION_COOKIE}=${sessionToken}` } : {}),
        ...headers,
      },
    ),
  );
}

describe("discovery metadata", () => {
  it("advertises the endpoints, PKCE and scopes from the request origin", async () => {
    const as = await (
      await authServerMetadata(new Request(`${ORIGIN}/.well-known/oauth-authorization-server`))
    ).json();
    expect(as).toMatchObject({
      issuer: ORIGIN,
      authorization_endpoint: `${ORIGIN}/oauth/authorize`,
      token_endpoint: `${ORIGIN}/api/oauth/token`,
      registration_endpoint: `${ORIGIN}/api/oauth/register`,
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: ["read", "write"],
    });

    // Behind the edge the public host arrives in forwarded headers.
    const proxied = await (
      await resourceMetadata(
        new Request("http://internal/x", {
          headers: {
            "x-forwarded-host": "www.hitasmash.com",
            "x-forwarded-proto": "https",
          },
        }),
      )
    ).json();
    expect(proxied).toMatchObject({
      resource: "https://www.hitasmash.com/mcp",
      authorization_servers: ["https://www.hitasmash.com"],
    });
  });
});

describe("POST /api/oauth/register", () => {
  it("registers Claude and ChatGPT, refuses every other redirect address", async () => {
    const claude = await registerClient();
    expect(claude.response.status).toBe(201);
    expect(claude.body).toMatchObject({
      token_endpoint_auth_method: "none",
      redirect_uris: [REDIRECT_URI],
    });

    expect(
      (await registerClient(["https://chatgpt.com/connector_platform_oauth_redirect"]))
        .response.status,
    ).toBe(201);

    for (const uri of ["https://evil.example.com/cb", "http://localhost:3000/cb"]) {
      const denied = await registerClient([uri]);
      expect(denied.response.status).toBe(400);
      expect(denied.body.error).toBe("invalid_redirect_uri");
    }
    // One bad URI poisons the whole registration.
    expect(
      (await registerClient([REDIRECT_URI, "https://evil.example.com/cb"])).response.status,
    ).toBe(400);
  });

  it("rejects a body that isn't a JSON object", async () => {
    const response = await register(
      new Request(`${ORIGIN}/api/oauth/register`, { method: "POST", body: "nope" }),
    );
    expect(response.status).toBe(400);
  });
});

describe("authorization + token flow over HTTP", () => {
  it("runs the whole connect: register, consent, token, then call /mcp as that user", async () => {
    const { user, token: session } = await signUpAndLogin({ name: "Zed" });
    const { body: client } = await registerClient();
    const { verifier, challenge } = pkcePair();

    const approved = await consent(client.client_id, challenge, session);
    expect(approved.status).toBe(303);
    const back = new URL(approved.headers.get("location")!);
    expect(back.origin + back.pathname).toBe(REDIRECT_URI);
    expect(back.searchParams.get("state")).toBe("st4te");
    const code = back.searchParams.get("code")!;
    expect(code).toBeTruthy();

    const issued = await token(
      form(`${ORIGIN}/api/oauth/token`, {
        grant_type: "authorization_code",
        code,
        client_id: client.client_id,
        redirect_uri: REDIRECT_URI,
        code_verifier: verifier,
      }),
    );
    expect(issued.status).toBe(200);
    expect(issued.headers.get("cache-control")).toBe("no-store");
    const tokens = await issued.json();
    expect(tokens).toMatchObject({ token_type: "Bearer", scope: "read write" });

    const me = await mcp(
      mcpRequest(
        "tools/call",
        { name: "get_me", arguments: {} },
        { token: tokens.access_token },
      ),
    );
    const payload = await me.json();
    expect(JSON.parse(payload.result.content[0].text).user.id).toBe(user.id);

    // Refresh through the endpoint, then revoke through the endpoint.
    const refreshed = await (
      await token(
        form(`${ORIGIN}/api/oauth/token`, {
          grant_type: "refresh_token",
          refresh_token: tokens.refresh_token,
          client_id: client.client_id,
        }),
      )
    ).json();
    expect(refreshed.access_token).toBeTruthy();
    const revoked = await revoke(
      form(`${ORIGIN}/api/oauth/revoke`, {
        token: refreshed.access_token,
        client_id: client.client_id,
      }),
    );
    expect(revoked.status).toBe(200);
    expect(
      (
        await mcp(
          mcpRequest("tools/list", {}, { token: refreshed.access_token }),
        )
      ).status,
    ).toBe(401);
  });

  it("lets the person approve read-only by unticking write", async () => {
    const { token: session } = await signUpAndLogin();
    const { body: client } = await registerClient();
    const { verifier, challenge } = pkcePair();

    const approved = await consent(client.client_id, challenge, session, {
      allow_write: "off",
    });
    const code = new URL(approved.headers.get("location")!).searchParams.get("code")!;
    const tokens = await (
      await token(
        form(`${ORIGIN}/api/oauth/token`, {
          grant_type: "authorization_code",
          code,
          client_id: client.client_id,
          redirect_uri: REDIRECT_URI,
          code_verifier: verifier,
        }),
      )
    ).json();
    expect(tokens.scope).toBe("read");
  });

  it("sends access_denied back to the client when the person cancels", async () => {
    const { token: session } = await signUpAndLogin();
    const { body: client } = await registerClient();
    const denied = await consent(client.client_id, pkcePair().challenge, session, {
      decision: "deny",
    });
    const back = new URL(denied.headers.get("location")!);
    expect(back.searchParams.get("error")).toBe("access_denied");
    expect(back.searchParams.get("state")).toBe("st4te");
    expect(back.searchParams.get("code")).toBeNull();
  });

  it("sends a signed-out person to the normal login, then back here", async () => {
    const { body: client } = await registerClient();
    const response = await consent(client.client_id, pkcePair().challenge, undefined);
    expect(response.status).toBe(303);
    const location = new URL(response.headers.get("location")!);
    expect(location.pathname).toBe("/login");
    const next = location.searchParams.get("next")!;
    expect(next.startsWith("/oauth/authorize?")).toBe(true);
    expect(next).toContain(`client_id=${client.client_id}`);
  });

  it("refuses cross-site consent posts and never mints a code for them", async () => {
    const { token: session } = await signUpAndLogin();
    const { body: client } = await registerClient();
    const crossSite: Record<string, string>[] = [
      { origin: "https://evil.example.com" },
      { "sec-fetch-site": "cross-site" },
    ];
    for (const headers of crossSite) {
      const response = await consent(
        client.client_id,
        pkcePair().challenge,
        session,
        {},
        headers,
      );
      expect(response.status).toBe(403);
    }
  });

  it("never redirects to an unregistered redirect_uri", async () => {
    const { token: session } = await signUpAndLogin();
    const { body: client } = await registerClient();
    const response = await consent(client.client_id, pkcePair().challenge, session, {
      redirect_uri: "https://evil.example.com/cb",
    });
    expect(response.status).toBe(400);
    expect(response.headers.get("location")).toBeNull();
  });

  it("answers token-endpoint failures in OAuth's error format", async () => {
    const { body: client } = await registerClient();
    const bad = await token(
      form(`${ORIGIN}/api/oauth/token`, {
        grant_type: "authorization_code",
        code: "nope",
        client_id: client.client_id,
        redirect_uri: REDIRECT_URI,
        code_verifier: "x".repeat(50),
      }),
    );
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ error: "invalid_grant" });

    const unsupported = await token(
      form(`${ORIGIN}/api/oauth/token`, { grant_type: "password" }),
    );
    expect(await unsupported.json()).toMatchObject({ error: "unsupported_grant_type" });
  });
});
