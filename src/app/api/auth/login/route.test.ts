import { describe, it, expect } from "vitest";
import { POST as signup } from "../signup/route";
import { POST as login } from "./route";
import { prisma } from "@/lib/prisma";

function jsonRequest(url: string, body: unknown) {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/auth/login", () => {
  // The signup route is bot-guarded; these tests go through it to create
  // users, so they send the hidden-captcha fields like the real form does.
  const botGuardFields = {
    website: "",
    formIssuedAt: Date.now() - 30_000,
  };

  it("logs in with correct credentials and sets a session cookie", async () => {
    await signup(
      jsonRequest("http://localhost/api/auth/signup", {
        email: "login-route@example.com",
        password: "password123",
        name: "Login Route",
        ...botGuardFields,
      }),
    );

    const response = await login(
      jsonRequest("http://localhost/api/auth/login", {
        email: "login-route@example.com",
        password: "password123",
      }),
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.user).toMatchObject({ email: "login-route@example.com" });
    expect(response.cookies.get("session")?.value).toBeTruthy();
  });

  it("returns 401 for wrong credentials", async () => {
    const response = await login(
      jsonRequest("http://localhost/api/auth/login", {
        email: "nobody@example.com",
        password: "whatever123",
      }),
    );

    expect(response.status).toBe(401);
  });
  it("returns 429 after the email window is exhausted without creating sessions", async () => {
    await signup(
      jsonRequest("http://localhost/api/auth/signup", {
        email: "limited-login@example.com",
        password: "password123",
        name: "Limited Login",
        ...botGuardFields,
      }),
    );

    for (let attempt = 0; attempt < 5; attempt++) {
      const response = await login(
        jsonRequest("http://localhost/api/auth/login", {
          email: "limited-login@example.com",
          password: "wrong-password",
        }),
      );
      expect(response.status).toBe(401);
    }

    const beforeSessions = await prisma.session.count();
    const response = await login(
      jsonRequest("http://localhost/api/auth/login", {
        email: "limited-login@example.com",
        password: "wrong-password",
      }),
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toMatch(/^\d+$/);
    expect(await prisma.session.count()).toBe(beforeSessions);
  });

  it("returns 429 after the IP window is exhausted", async () => {
    for (let attempt = 0; attempt < 10; attempt++) {
      const response = await login(
        jsonRequest("http://localhost/api/auth/login", {
          email: `limited-ip-${attempt}@example.com`,
          password: "wrong-password",
        }),
      );
      expect(response.status).toBe(401);
    }

    const response = await login(
      jsonRequest("http://localhost/api/auth/login", {
        email: "limited-ip-final@example.com",
        password: "wrong-password",
      }),
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toMatch(/^\d+$/);
  });
});
