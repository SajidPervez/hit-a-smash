import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { POST as requestRoute } from "./route";
import { POST as confirmRoute } from "../confirm/route";
import { prisma } from "@/lib/prisma";
import { signUp } from "@/server/auth/authService";

function jsonRequest(url: string, body: unknown) {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ success: true }),
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("password-reset request/confirm routes", () => {
  it("answers generically for unknown emails (no account probing)", async () => {
    const response = await requestRoute(
      jsonRequest("http://localhost/api/auth/password-reset/request", {
        email: "nobody@example.com",
      }),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.sent).toBe(true);
    expect(body.devLink).toBeUndefined();
  });

  it("mints a dev link for a password account when email isn't configured", async () => {
    const user = await signUp({
      email: `reset-route-${Math.random()}@example.com`,
      password: "password123",
      name: "Reset Route",
    });

    const response = await requestRoute(
      jsonRequest("http://localhost/api/auth/password-reset/request", {
        email: user.email,
      }),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.devLink).toMatch(/\/reset-password\?token=/);
  });

  it("rejects a failed Turnstile verification before anything else", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: false, "error-codes": ["invalid-input-response"] }),
    }));

    const response = await requestRoute(
      jsonRequest("http://localhost/api/auth/password-reset/request", {
        email: "someone@example.com",
        turnstileToken: "bad",
      }),
    );
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.verificationFailed).toBe(true);
  });

  it("returns 429 when the email window is exhausted", async () => {
    const email = `limited-reset-${Math.random()}@example.com`;
    for (let attempt = 0; attempt < 5; attempt++) {
      const response = await requestRoute(
        jsonRequest("http://localhost/api/auth/password-reset/request", {
          email,
        }),
      );
      expect(response.status).toBe(200);
    }
    const response = await requestRoute(
      jsonRequest("http://localhost/api/auth/password-reset/request", { email }),
    );
    expect(response.status).toBe(429);
  });

  it("confirms with the emailed token, sets the password, and starts a session", async () => {
    const user = await signUp({
      email: `confirm-${Math.random()}@example.com`,
      password: "password123",
      name: "Confirm Route",
    });
    const request = await requestRoute(
      jsonRequest("http://localhost/api/auth/password-reset/request", {
        email: user.email,
      }),
    );
    const devLink: string = (await request.json()).devLink;
    const token = new URL(devLink).searchParams.get("token")!;

    const confirm = await confirmRoute(
      jsonRequest("http://localhost/api/auth/password-reset/confirm", {
        token,
        password: "newpassword99",
      }),
    );
    expect(confirm.status).toBe(200);
    expect(confirm.cookies.get("session")?.value).toBeTruthy();

    const row = await prisma.user.findUniqueOrThrow({
      where: { email: user.email },
    });
    const bcrypt = (await import("bcryptjs")).default;
    expect(await bcrypt.compare("newpassword99", row.passwordHash!)).toBe(true);
  });

  it("rejects a reused token", async () => {
    const user = await signUp({
      email: `reuse-${Math.random()}@example.com`,
      password: "password123",
      name: "Reuse Route",
    });
    const request = await requestRoute(
      jsonRequest("http://localhost/api/auth/password-reset/request", {
        email: user.email,
      }),
    );
    const token = new URL((await request.json()).devLink).searchParams.get("token")!;

    const first = await confirmRoute(
      jsonRequest("http://localhost/api/auth/password-reset/confirm", {
        token,
        password: "newpassword99",
      }),
    );
    expect(first.status).toBe(200);

    const second = await confirmRoute(
      jsonRequest("http://localhost/api/auth/password-reset/confirm", {
        token,
        password: "another1234",
      }),
    );
    expect(second.status).toBe(400);
  });

  it("rejects weak passwords on confirm", async () => {
    const confirm = await confirmRoute(
      jsonRequest("http://localhost/api/auth/password-reset/confirm", {
        token: "whatever",
        password: "short",
      }),
    );
    expect(confirm.status).toBe(400);
  });
});
