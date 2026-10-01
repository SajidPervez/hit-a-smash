import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/prisma";
import { POST } from "./route";

function signupRequest(body: unknown) {
  return new Request("http://localhost/api/auth/signup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

// What the real signup form sends: an empty honeypot and a server-minted
// render timestamp old enough to pass the fill-time check.
function botGuardFields(overrides: Record<string, unknown> = {}) {
  return {
    website: "",
    formIssuedAt: Date.now() - 30_000,
    ...overrides,
  };
}

describe("POST /api/auth/signup", () => {
  it("creates a user, returns 201, and sets a session cookie", async () => {
    const response = await POST(
      signupRequest({
        email: "route@example.com",
        password: "password123",
        name: "Router",
        ...botGuardFields(),
      }),
    );

    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.user).toMatchObject({
      email: "route@example.com",
      name: "Router",
    });

    const cookie = response.cookies.get("session");
    expect(cookie?.value).toBeTruthy();
  });

  it("returns 409 when the email is already registered", async () => {
    await POST(
      signupRequest({
        email: "dupe-route@example.com",
        password: "password123",
        name: "First",
        ...botGuardFields(),
      }),
    );

    const response = await POST(
      signupRequest({
        email: "dupe-route@example.com",
        password: "password123",
        name: "Second",
        ...botGuardFields(),
      }),
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Email already in use" });
  });

  it("returns 400 for an invalid payload", async () => {
    const response = await POST(
      signupRequest({ email: "not-an-email", password: "123", name: "" }),
    );

    expect(response.status).toBe(400);
  });

  it("returns 400 for a password without a number and stores nothing", async () => {
    const response = await POST(
      signupRequest({
        email: "letters-only@example.com",
        password: "abcdefgh",
        name: "Letters Only",
        ...botGuardFields(),
      }),
    );

    expect(response.status).toBe(400);
    expect(
      await prisma.user.findUnique({
        where: { email: "letters-only@example.com" },
      }),
    ).toBeNull();
  });

  it("rejects a filled honeypot without creating anything", async () => {
    const response = await POST(
      signupRequest({
        email: "bot@example.com",
        password: "password123",
        name: "Spam Bot",
        ...botGuardFields({ website: "http://spam.example" }),
      }),
    );

    expect(response.status).toBe(400);
    expect(
      await prisma.user.findUnique({ where: { email: "bot@example.com" } }),
    ).toBeNull();
  });

  it("rejects a submission faster than a human could fill the form", async () => {
    const response = await POST(
      signupRequest({
        email: "instant@example.com",
        password: "password123",
        name: "Too Fast",
        ...botGuardFields({ formIssuedAt: Date.now() }),
      }),
    );

    expect(response.status).toBe(400);
    expect(
      await prisma.user.findUnique({
        where: { email: "instant@example.com" },
      }),
    ).toBeNull();
  });

  it("rejects a submission without the hidden-captcha fields", async () => {
    const response = await POST(
      signupRequest({
        email: "raw-post@example.com",
        password: "password123",
        name: "Raw Post",
      }),
    );

    expect(response.status).toBe(400);
    expect(
      await prisma.user.findUnique({
        where: { email: "raw-post@example.com" },
      }),
    ).toBeNull();
  });

  it("returns 429 after the email window is exhausted without mutating state", async () => {
    const payload = {
      email: "limited-signup@example.com",
      password: "password123",
      name: "Limited Signup",
      ...botGuardFields(),
    };
    for (let attempt = 0; attempt < 5; attempt++) {
      const response = await POST(signupRequest(payload));
      expect(response.status).toBe(attempt === 0 ? 201 : 409);
    }

    const beforeUsers = await prisma.user.count();
    const beforeSessions = await prisma.session.count();
    const response = await POST(signupRequest(payload));

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toMatch(/^\d+$/);
    expect(await prisma.user.count()).toBe(beforeUsers);
    expect(await prisma.session.count()).toBe(beforeSessions);
  });

  it("returns 429 after the IP window is exhausted", async () => {
    for (let attempt = 0; attempt < 10; attempt++) {
      const response = await POST(
        signupRequest({
          email: `limited-signup-ip-${attempt}@example.com`,
          password: "password123",
          name: "Limited Signup",
          ...botGuardFields(),
        }),
      );
      expect(response.status).toBe(201);
    }

    const beforeUsers = await prisma.user.count();
    const response = await POST(
      signupRequest({
        email: "limited-signup-ip-final@example.com",
        password: "password123",
        name: "Limited Signup",
        ...botGuardFields(),
      }),
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toMatch(/^\d+$/);
    expect(await prisma.user.count()).toBe(beforeUsers);
  });
});
