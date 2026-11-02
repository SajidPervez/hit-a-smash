import { describe, it, expect } from "vitest";
import {
  signUp,
  logIn,
  updateProfile,
  DuplicateEmailError,
  InvalidCredentialsError,
  SocialOnlyAccountError,
  PasswordConfirmationError,
} from "./authService";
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

  it("keeps stray spaces out of the stored name", async () => {
    const user = await signUp({
      email: "spaces@example.com",
      password: "correct horse battery staple",
      name: "  Misbah Sabir ",
    });

    expect(user.name).toBe("Misbah Sabir");
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.name).toBe("Misbah Sabir");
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

describe("updateProfile", () => {
  it("changes the name without requiring a password", async () => {
    const user = await signUp({
      email: "rename@example.com",
      password: "password123",
      name: "Old Name",
    });

    const updated = await updateProfile({
      userId: user.id,
      name: "New Name",
      email: user.email,
    });

    expect(updated.name).toBe("New Name");
    expect(updated.email).toBe("rename@example.com");
    const stored = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    expect(stored.name).toBe("New Name");
  });

  it("changes the email when the current password is confirmed", async () => {
    const user = await signUp({
      email: "move@example.com",
      password: "password123",
      name: "Ana",
    });

    const updated = await updateProfile({
      userId: user.id,
      name: "Ana",
      email: "moved@example.com",
      currentPassword: "password123",
    });

    expect(updated.email).toBe("moved@example.com");
    const stored = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    expect(stored.email).toBe("moved@example.com");
  });

  it("still logs in with the new email after it changes", async () => {
    const user = await signUp({
      email: "relogin@example.com",
      password: "password123",
      name: "Ana",
    });
    await updateProfile({
      userId: user.id,
      name: "Ana",
      email: "relogin-new@example.com",
      currentPassword: "password123",
    });

    const loggedIn = await logIn({
      email: "relogin-new@example.com",
      password: "password123",
    });

    expect(loggedIn).toMatchObject({
      id: user.id,
      email: "relogin-new@example.com",
    });
  });

  it("rejects an email change with the wrong current password and keeps the old email", async () => {
    const user = await signUp({
      email: "wrongpw@example.com",
      password: "password123",
      name: "Ana",
    });

    await expect(
      updateProfile({
        userId: user.id,
        name: "Ana",
        email: "wrongpw-new@example.com",
        currentPassword: "not-my-password",
      }),
    ).rejects.toThrow(PasswordConfirmationError);

    const stored = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    expect(stored.email).toBe("wrongpw@example.com");
  });

  it("rejects an email change with no current password at all", async () => {
    const user = await signUp({
      email: "nopw@example.com",
      password: "password123",
      name: "Ana",
    });

    await expect(
      updateProfile({
        userId: user.id,
        name: "Ana",
        email: "nopw-new@example.com",
      }),
    ).rejects.toThrow(PasswordConfirmationError);
  });

  it("rejects an email change onto an email another account already uses", async () => {
    await signUp({
      email: "taken@example.com",
      password: "password123",
      name: "Taken",
    });
    const user = await signUp({
      email: "mover@example.com",
      password: "password123",
      name: "Mover",
    });

    await expect(
      updateProfile({
        userId: user.id,
        name: "Mover",
        email: "taken@example.com",
        currentPassword: "password123",
      }),
    ).rejects.toThrow(DuplicateEmailError);
  });

  it("refuses an email change for a social sign-in account", async () => {
    const user = await prisma.user.create({
      data: { email: "social@example.com", name: "Social", passwordHash: null },
    });

    await expect(
      updateProfile({
        userId: user.id,
        name: "Social",
        email: "social-new@example.com",
        currentPassword: "whatever",
      }),
    ).rejects.toThrow(SocialOnlyAccountError);

    const stored = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    expect(stored.email).toBe("social@example.com");
  });

  it("trims whitespace from the submitted name", async () => {
    const user = await signUp({
      email: "trim@example.com",
      password: "password123",
      name: "Ana",
    });

    const updated = await updateProfile({
      userId: user.id,
      name: "  Ana Lee  ",
      email: user.email,
    });

    expect(updated.name).toBe("Ana Lee");
  });
});
