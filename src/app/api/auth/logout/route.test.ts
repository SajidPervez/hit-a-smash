import { describe, it, expect } from "vitest";
import { POST as signup } from "../signup/route";
import { POST as logout } from "./route";
import { getUserFromToken } from "@/server/auth/sessionService";

function jsonRequest(url: string, body: unknown) {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/auth/logout", () => {
  it("clears the session cookie and invalidates the token", async () => {
    const signupResponse = await signup(
      jsonRequest("http://localhost/api/auth/signup", {
        email: "logout-route@example.com",
        password: "password123",
        name: "Logout Route",
        // Hidden-captcha fields the real form posts.
        website: "",
        formIssuedAt: Date.now() - 30_000,
      }),
    );
    const token = signupResponse.cookies.get("session")!.value;

    const logoutRequest = new Request("http://localhost/api/auth/logout", {
      method: "POST",
      headers: { cookie: `session=${token}` },
    });
    const response = await logout(logoutRequest);

    expect(response.status).toBe(200);
    expect(await getUserFromToken(token)).toBeNull();
  });
});
