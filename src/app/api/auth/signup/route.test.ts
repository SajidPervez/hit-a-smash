import { describe, it, expect } from "vitest";
import { POST } from "./route";

function signupRequest(body: unknown) {
  return new Request("http://localhost/api/auth/signup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/auth/signup", () => {
  it("creates a user, returns 201, and sets a session cookie", async () => {
    const response = await POST(
      signupRequest({
        email: "route@example.com",
        password: "password123",
        name: "Router",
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
      }),
    );

    const response = await POST(
      signupRequest({
        email: "dupe-route@example.com",
        password: "password123",
        name: "Second",
      }),
    );

    expect(response.status).toBe(409);
  });

  it("returns 400 for an invalid payload", async () => {
    const response = await POST(
      signupRequest({ email: "not-an-email", password: "123", name: "" }),
    );

    expect(response.status).toBe(400);
  });
});
