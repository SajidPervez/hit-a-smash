import { describe, it, expect } from "vitest";
import { signUp, logIn, DuplicateEmailError, InvalidCredentialsError } from "./authService";
import { prisma } from "@/lib/prisma";

describe("signUp", () => {
  it("rejects signup with an email already in use", async () => {
    await signUp({
      email: "dupe@example.com",
      password: "first password",
      name: "First",
    });

    await expect(
      signUp({
        email: "dupe@example.com",
        password: "second password",
        name: "Second",
      }),
    ).rejects.toThrow(DuplicateEmailError);
  });

  it("creates a new user and returns their public profile", async () => {
    const user = await signUp({
      email: "ana@example.com",
      password: "correct horse battery staple",
      name: "Ana",
    });

    expect(user).toMatchObject({
      email: "ana@example.com",
      name: "Ana",
    });
    expect(user.id).toBeTruthy();

    const stored = await prisma.user.findUniqueOrThrow({
      where: { email: "ana@example.com" },
    });
    expect(stored.passwordHash).not.toBe("correct horse battery staple");
  });
});

describe("logIn", () => {
  it("logs in with correct email and password", async () => {
    await signUp({
      email: "ana@example.com",
      password: "correct horse battery staple",
      name: "Ana",
    });

    const user = await logIn({
      email: "ana@example.com",
      password: "correct horse battery staple",
    });

    expect(user).toMatchObject({ email: "ana@example.com", name: "Ana" });
  });

  it("rejects login with wrong password", async () => {
    await signUp({
      email: "ana@example.com",
      password: "correct horse battery staple",
      name: "Ana",
    });

    await expect(
      logIn({ email: "ana@example.com", password: "wrong password" }),
    ).rejects.toThrow(InvalidCredentialsError);
  });

  it("rejects login for an unknown email", async () => {
    await expect(
      logIn({ email: "nobody@example.com", password: "whatever" }),
    ).rejects.toThrow(InvalidCredentialsError);
  });
});
