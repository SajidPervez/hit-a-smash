import { afterEach, describe, expect, it, vi } from "vitest";
import { verifyTurnstileToken, isTurnstileConfigured } from "./turnstile";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("verifyTurnstileToken", () => {
  it("skips verification when no secret key is configured", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    expect(isTurnstileConfigured()).toBe(false);

    const result = await verifyTurnstileToken("any-token");
    expect(result).toEqual({ configured: false, ok: true, errorCodes: [] });
  });

  it("rejects a missing token when configured", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");

    const result = await verifyTurnstileToken(null);
    expect(result.configured).toBe(true);
    expect(result.ok).toBe(false);
  });

  it("verifies a token against siteverify and reports success", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await verifyTurnstileToken("good-token", "203.0.113.7");
    expect(result).toMatchObject({ configured: true, ok: true });

    const body = fetchMock.mock.calls[0][1].body as URLSearchParams;
    expect(body.get("secret")).toBe("secret");
    expect(body.get("response")).toBe("good-token");
    expect(body.get("remoteip")).toBe("203.0.113.7");
  });

  it("reports failure when siteverify says the token is bad", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ success: false, "error-codes": ["invalid-input-response"] }),
      }),
    );

    const result = await verifyTurnstileToken("bad-token");
    expect(result.ok).toBe(false);
    expect(result.errorCodes).toContain("invalid-input-response");
  });

  it("fails closed on a siteverify outage or timeout", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    const result = await verifyTurnstileToken("token");
    expect(result.ok).toBe(false);
    expect(result.errorCodes).toContain("siteverify-unreachable");
  });
});