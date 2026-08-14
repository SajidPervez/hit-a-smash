import { describe, it, expect } from "vitest";
import { POST as signup } from "../signup/route";
import { POST as login } from "./route";

function jsonRequest(url: string, body: unknown) {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/auth/login", () => {
  it("logs in with correct credentials and sets a session cookie", async () => {
    await signup(
      jsonRequest("http://localhost/api/auth/signup", {
        email: "login-route@example.com",
        password: "password123",
        name: "Login Route",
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
});
