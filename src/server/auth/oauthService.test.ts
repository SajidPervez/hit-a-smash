import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  // PROVIDERS captures the env at module init, so stub the env and force a
  // fresh import for every test.
  vi.stubEnv("GOOGLE_CLIENT_ID", "google-client-id");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "google-client-secret");
  vi.stubEnv("FACEBOOK_CLIENT_ID", "facebook-client-id");
  vi.stubEnv("FACEBOOK_CLIENT_SECRET", "facebook-client-secret");
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("requestOrigin", () => {
  it("prefers the forwarded host/proto behind the Vercel edge", async () => {
    const { requestOrigin } = await import("./oauthService");
    const request = new Request("https://internal-host.example/login", {
      headers: {
        "x-forwarded-host": "www.hitasmash.com",
        "x-forwarded-proto": "https",
      },
    });
    expect(requestOrigin(request)).toBe("https://www.hitasmash.com");
  });

  it("takes the first value when forwarded headers are chained", async () => {
    const { requestOrigin } = await import("./oauthService");
    const request = new Request("https://internal-host.example/login", {
      headers: {
        "x-forwarded-host": "www.hitasmash.com, internal-host.example",
        "x-forwarded-proto": "https,http",
      },
    });
    expect(requestOrigin(request)).toBe("https://www.hitasmash.com");
  });

  it("falls back to the request URL origin without forwarded headers", async () => {
    const { requestOrigin } = await import("./oauthService");
    const request = new Request("http://localhost:3000/login");
    expect(requestOrigin(request)).toBe("http://localhost:3000");
  });
});

describe("buildAuthorizeUrl", () => {
  it("points the redirect_uri at the origin the flow started on", async () => {
    const { buildAuthorizeUrl } = await import("./oauthService");
    const authorizeUrl = new URL(
      buildAuthorizeUrl("google", "state-123", "https://www.hitasmash.com"),
    );
    expect(`${authorizeUrl.origin}${authorizeUrl.pathname}`).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth",
    );
    expect(authorizeUrl.searchParams.get("redirect_uri")).toBe(
      "https://www.hitasmash.com/api/auth/oauth/google/callback",
    );
    expect(authorizeUrl.searchParams.get("state")).toBe("state-123");
    expect(authorizeUrl.searchParams.get("response_type")).toBe("code");
  });

  it("keeps Facebook callbacks on the given origin too", async () => {
    const { buildAuthorizeUrl } = await import("./oauthService");
    const authorizeUrl = new URL(
      buildAuthorizeUrl("facebook", "state-456", "http://localhost:3000"),
    );
    expect(authorizeUrl.searchParams.get("redirect_uri")).toBe(
      "http://localhost:3000/api/auth/oauth/facebook/callback",
    );
  });
});
