import { describe, it, expect } from "vitest";
import { getCurrentUser, requireUser, UnauthorizedError } from "./requestAuth";
import { signUp } from "./authService";
import { createSession } from "./sessionService";
import { SESSION_COOKIE } from "./cookies";

function requestWithCookie(token?: string) {
  const headers: Record<string, string> = {};
  if (token) headers["cookie"] = `${SESSION_COOKIE}=${token}`;
  return new Request("http://localhost/api/whatever", { headers });
}

describe("getCurrentUser", () => {
  it("resolves the user for a request carrying a valid session cookie", async () => {
    const user = await signUp({
      email: "guard@example.com",
      password: "password123",
      name: "Guard",
    });
    const { token } = await createSession(user.id);

    const resolved = await getCurrentUser(requestWithCookie(token));

    expect(resolved).toMatchObject({ id: user.id, email: user.email });
  });

  it("returns null when there is no session cookie", async () => {
    expect(await getCurrentUser(requestWithCookie())).toBeNull();
  });
});

describe("requireUser", () => {
  it("throws UnauthorizedError when there is no valid session", async () => {
    await expect(requireUser(requestWithCookie())).rejects.toThrow(
      UnauthorizedError,
    );
  });
});
