import { describe, it, expect } from "vitest";
import { PATCH } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";

function profileRequest(opts: { body: unknown; token?: string }) {
  return jsonRequest("http://localhost/api/user/profile", {
    method: "PATCH",
    ...opts,
  });
}

describe("PATCH /api/user/profile", () => {
  it("updates the signed-in user's name", async () => {
    const { user, token } = await signUpAndLogin();

    const response = await PATCH(
      profileRequest({
        body: { name: "Renamed User", email: user.email },
        token,
      }),
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.user).toMatchObject({ name: "Renamed User", email: user.email });
  });

  it("changes the email when the correct current password is supplied", async () => {
    const { user, token } = await signUpAndLogin();

    const response = await PATCH(
      profileRequest({
        body: {
          name: user.name,
          email: "relocated@example.com",
          currentPassword: "password123",
        },
        token,
      }),
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.user.email).toBe("relocated@example.com");
  });

  it("returns 403 when the email changes without the current password", async () => {
    const { user, token } = await signUpAndLogin();

    const response = await PATCH(
      profileRequest({
        body: { name: user.name, email: "relocated@example.com" },
        token,
      }),
    );

    expect(response.status).toBe(403);
  });

  it("returns 403 when the current password is wrong", async () => {
    const { user, token } = await signUpAndLogin();

    const response = await PATCH(
      profileRequest({
        body: {
          name: user.name,
          email: "relocated@example.com",
          currentPassword: "not-it",
        },
        token,
      }),
    );

    expect(response.status).toBe(403);
    const stored = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    expect(stored.email).toBe(user.email);
  });

  it("returns 409 when the new email belongs to another account", async () => {
    const { user: other } = await signUpAndLogin({
      email: "occupied@example.com",
    });
    const { token } = await signUpAndLogin();

    const response = await PATCH(
      profileRequest({
        body: {
          name: "Me",
          email: other.email,
          currentPassword: "password123",
        },
        token,
      }),
    );

    expect(response.status).toBe(409);
  });

  it("returns 400 for an invalid body", async () => {
    const { user, token } = await signUpAndLogin();

    const response = await PATCH(
      profileRequest({ body: { name: "", email: "not-an-email" }, token }),
    );

    expect(response.status).toBe(400);
    expect((await response.json()).error).toBeTruthy();
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).name,
    ).toBe(user.name);
  });

  it("returns 401 without a session", async () => {
    const response = await PATCH(
      profileRequest({ body: { name: "X", email: "x@example.com" } }),
    );

    expect(response.status).toBe(401);
  });
});
