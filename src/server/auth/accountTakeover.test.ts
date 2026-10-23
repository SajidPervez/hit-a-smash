import { describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import {
  DuplicateEmailError,
  SocialOnlyAccountError,
  logIn,
  signUp,
  updateProfile,
} from "./authService";
import { createSession, getUserFromToken } from "./sessionService";
import { findOrCreateMagicUser } from "./magicLinkService";
import { findOrCreateOAuthUser } from "./oauthService";
import {
  confirmPasswordReset,
  createPasswordResetToken,
} from "./passwordResetService";

const victimEmail = () => `victim-${Math.random()}@example.com`;

/** The attacker registers a password account for someone else's address. */
async function attackerPreRegisters(email: string) {
  const attacker = await signUp({
    email,
    password: "attacker-pass1",
    name: "Attacker",
  });
  const { token } = await createSession(attacker.id);
  return { attacker, token };
}

describe("signup", () => {
  it("stores the email lowercase and leaves it unverified", async () => {
    const user = await signUp({
      email: "  Bob.Smith@Example.COM ",
      password: "password123",
      name: "Bob",
    });

    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.email).toBe("bob.smith@example.com");
    expect(row.emailVerifiedAt).toBeNull();
  });

  it("treats the same address with different casing as already registered", async () => {
    await signUp({ email: "casey@example.com", password: "password123", name: "A" });

    await expect(
      signUp({ email: "Casey@Example.com", password: "password123", name: "B" }),
    ).rejects.toBeInstanceOf(DuplicateEmailError);
  });
});

describe("login", () => {
  it("still finds an older account whose email was stored with capitals, as typed", async () => {
    await prisma.user.create({
      data: {
        email: "Legacy@Example.com",
        name: "Legacy",
        passwordHash: await bcrypt.hash("password123", 10),
        emailVerifiedAt: new Date(),
      },
    });

    expect((await logIn({ email: "Legacy@Example.com", password: "password123" })).name).toBe("Legacy");
  });

  it("accepts any casing for accounts created from now on", async () => {
    await signUp({ email: "Dana@Example.com", password: "password123", name: "Dana" });

    for (const typed of ["dana@example.com", "Dana@Example.com", "DANA@EXAMPLE.COM"]) {
      expect((await logIn({ email: typed, password: "password123" })).name).toBe("Dana");
    }
  });
});

describe("pre-registered (unverified) accounts", () => {
  it("evicts the creator when the real owner signs in with a magic link", async () => {
    const email = victimEmail();
    const { attacker, token } = await attackerPreRegisters(email);

    const victim = await findOrCreateMagicUser(email);

    // Same account, but the attacker's password and session are gone.
    expect(victim.id).toBe(attacker.id);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: attacker.id } });
    expect(row.passwordHash).toBeNull();
    expect(row.emailVerifiedAt).not.toBeNull();
    expect(await getUserFromToken(token)).toBeNull();
    await expect(
      logIn({ email, password: "attacker-pass1" }),
    ).rejects.toBeInstanceOf(SocialOnlyAccountError);
  });

  it("does the same when the real owner signs in with Google", async () => {
    const email = victimEmail();
    const { attacker, token } = await attackerPreRegisters(email);

    const victim = await findOrCreateOAuthUser({ email, name: "Victim" });

    expect(victim.id).toBe(attacker.id);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: attacker.id } });
    expect(row.passwordHash).toBeNull();
    expect(await getUserFromToken(token)).toBeNull();
  });

  it("leaves an already-verified account's password and sessions alone", async () => {
    const email = victimEmail();
    const { attacker, token } = await attackerPreRegisters(email);
    // Verified earlier (e.g. an account that existed before verification shipped).
    await prisma.user.update({
      where: { id: attacker.id },
      data: { emailVerifiedAt: new Date() },
    });

    await findOrCreateOAuthUser({ email, name: "Owner" });
    await findOrCreateMagicUser(email);

    const row = await prisma.user.findUniqueOrThrow({ where: { id: attacker.id } });
    expect(row.passwordHash).not.toBeNull();
    expect(await getUserFromToken(token)).not.toBeNull();
  });

  it("marks accounts created through Google or a magic link as verified", async () => {
    const google = await findOrCreateOAuthUser({ email: victimEmail(), name: "G" });
    const magic = await findOrCreateMagicUser(victimEmail());

    for (const id of [google.id, magic.id]) {
      const row = await prisma.user.findUniqueOrThrow({ where: { id } });
      expect(row.emailVerifiedAt).not.toBeNull();
    }
  });
});

describe("password reset", () => {
  it("signs out every existing session and verifies the address", async () => {
    const email = victimEmail();
    const { attacker, token } = await attackerPreRegisters(email);
    const resetToken = (await createPasswordResetToken({ email }))!;

    await confirmPasswordReset({ token: resetToken, password: "brand-new-pass1" });

    expect(await getUserFromToken(token)).toBeNull();
    const row = await prisma.user.findUniqueOrThrow({ where: { id: attacker.id } });
    expect(row.emailVerifiedAt).not.toBeNull();
    expect((await logIn({ email, password: "brand-new-pass1" })).id).toBe(attacker.id);
  });
});

describe("changing your email", () => {
  async function accountWithTwoSessions() {
    const user = await signUp({
      email: victimEmail(),
      password: "password123",
      name: "Pat",
    });
    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerifiedAt: new Date() },
    });
    const current = (await createSession(user.id)).token;
    const other = (await createSession(user.id)).token;
    return { user, current, other };
  }

  it("marks the new address unverified and signs out other sessions", async () => {
    const { user, current, other } = await accountWithTwoSessions();

    await updateProfile({
      userId: user.id,
      name: "Pat",
      email: "New.Address@Example.com",
      currentPassword: "password123",
      currentSessionToken: current,
    });

    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.email).toBe("new.address@example.com");
    expect(row.emailVerifiedAt).toBeNull();
    expect(await getUserFromToken(current)).not.toBeNull();
    expect(await getUserFromToken(other)).toBeNull();
  });

  it("doesn't treat re-submitting the same address as a change", async () => {
    const { user, current, other } = await accountWithTwoSessions();

    await updateProfile({
      userId: user.id,
      name: "Pat Renamed",
      email: user.email.toUpperCase(),
      currentSessionToken: current,
    });

    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.name).toBe("Pat Renamed");
    expect(row.emailVerifiedAt).not.toBeNull();
    expect(await getUserFromToken(other)).not.toBeNull();
  });

  it("refuses an address another account already uses, whatever the casing", async () => {
    const { user } = await accountWithTwoSessions();
    await signUp({ email: "taken@example.com", password: "password123", name: "T" });

    await expect(
      updateProfile({
        userId: user.id,
        name: "Pat",
        email: "TAKEN@example.com",
        currentPassword: "password123",
      }),
    ).rejects.toBeInstanceOf(DuplicateEmailError);
  });
});
