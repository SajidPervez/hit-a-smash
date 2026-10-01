import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { POST } from "./route";

function request(body: unknown) {
  return new Request("http://localhost:3000/api/auth/magic-link/request", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function botGuardFields(overrides: Record<string, unknown> = {}) {
  return {
    website: "",
    formIssuedAt: Date.now() - 30_000,
    ...overrides,
  };
}

describe("POST /api/auth/magic-link/request", () => {
  it("creates a token and falls back to a dev link without email credentials", async () => {
    const response = await POST(
      request({ email: "dev-link@example.com", ...botGuardFields() }),
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    // No RESEND_API_KEY in the test env: the dev fallback hands the link to
    // the caller (local development only) instead of sending an email.
    expect(body.sent).toBe(false);
    expect(body.devLink).toMatch(
      /^http:\/\/localhost:3000\/api\/auth\/magic-link\/verify\?token=[0-9a-f]{64}$/,
    );

    const stored = await prisma.magicLinkToken.findFirst();
    expect(stored!.email).toBe("dev-link@example.com");
  });

  it("rejects a filled honeypot without creating a token", async () => {
    const response = await POST(
      request({
        email: "bot@example.com",
        ...botGuardFields({ website: "http://spam.example" }),
      }),
    );

    expect(response.status).toBe(400);
    expect(await prisma.magicLinkToken.count()).toBe(0);
  });

  it("rejects an instant (bot-speed) submission", async () => {
    const response = await POST(
      request({
        email: "fast@example.com",
        ...botGuardFields({ formIssuedAt: Date.now() }),
      }),
    );

    expect(response.status).toBe(400);
    expect(await prisma.magicLinkToken.count()).toBe(0);
  });

  it("returns 400 for an invalid email", async () => {
    const response = await POST(
      request({ email: "not-an-email", ...botGuardFields() }),
    );

    expect(response.status).toBe(400);
    expect(await prisma.magicLinkToken.count()).toBe(0);
  });

  it("sanitizes the next param baked into the email link", async () => {
    const response = await POST(
      request({
        email: "next@example.com",
        next: "https://evil.example",
        ...botGuardFields(),
      }),
    );

    const body = await response.json();
    expect(body.devLink).not.toContain("evil.example");
    expect(body.devLink).not.toContain("next=");
  });

  it("returns 429 after the email window is exhausted", async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      await POST(
        request({ email: "limited@example.com", ...botGuardFields() }),
      );
    }

    const response = await POST(
      request({ email: "limited@example.com", ...botGuardFields() }),
    );
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toMatch(/^\d+$/);
  });
});
