import { describe, it, expect } from "vitest";
import { createSession, getUserFromToken, destroySession } from "./sessionService";
import { signUp } from "./authService";

describe("createSession / getUserFromToken", () => {
  it("resolves the owning user for a freshly created session token", async () => {
    const user = await signUp({
      email: "sess@example.com",
      password: "password123",
      name: "Sess",
    });

    const { token } = await createSession(user.id);
    const resolved = await getUserFromToken(token);

    expect(resolved).toMatchObject({ id: user.id, email: user.email });
  });

  it("returns null for an unknown token", async () => {
    const resolved = await getUserFromToken("not-a-real-token");
    expect(resolved).toBeNull();
  });
});

describe("destroySession", () => {
  it("invalidates the token so it no longer resolves a user", async () => {
    const user = await signUp({
      email: "sess2@example.com",
      password: "password123",
      name: "Sess2",
    });
    const { token } = await createSession(user.id);

    await destroySession(token);

    expect(await getUserFromToken(token)).toBeNull();
  });
});
