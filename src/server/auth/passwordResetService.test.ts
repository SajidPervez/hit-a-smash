import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/prisma";
import { signUp } from "@/server/auth/authService";
import {
  createPasswordResetToken,
  confirmPasswordReset,
  PasswordResetInvalidError,
  PasswordResetExpiredError,
} from "./passwordResetService";

async function createPasswordUser() {
  return signUp({
    email: `reset-${Math.random()}@example.com`,
    password: "password123",
    name: "Reset User",
  });
}

describe("createPasswordResetToken", () => {
  it("mints a single-use token for a password account", async () => {
    const user = await createPasswordUser();

    const token = await createPasswordResetToken({ email: user.email });
    expect(token).toBeTruthy();

    const rows = await prisma.passwordResetToken.findMany({
      where: { email: user.email },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).not.toBe(token); // only the hash is stored
    expect(rows[0].usedAt).toBeNull();
    expect(rows[0].expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("returns null for unknown emails and social-only accounts", async () => {
    expect(
      await createPasswordResetToken({ email: "nobody@example.com" }),
    ).toBeNull();

    // A social-only account (no password) has nothing to reset.
    const socialUser = await prisma.user.create({
      data: { email: `social-${Math.random()}@example.com`, name: "Social", passwordHash: null },
    });
    expect(
      await createPasswordResetToken({ email: socialUser.email }),
    ).toBeNull();
  });

  it("discards the previous live token when a new one is requested", async () => {
    const user = await createPasswordUser();

    const first = await createPasswordResetToken({ email: user.email });
    const second = await createPasswordResetToken({ email: user.email });
    expect(first).not.toBe(second);

    const rows = await prisma.passwordResetToken.findMany({
      where: { email: user.email, usedAt: null },
    });
    expect(rows).toHaveLength(1);
  });
});

describe("confirmPasswordReset", () => {
  it("sets the new password and consumes the token", async () => {
    const user = await createPasswordUser();
    const token = (await createPasswordResetToken({ email: user.email }))!;

    const resetUser = await confirmPasswordReset({
      token,
      password: "newpassword99",
    });
    expect(resetUser?.email).toBe(user.email);

    // Old password no longer matches; new one does.
    const row = await prisma.user.findUniqueOrThrow({
      where: { email: user.email },
    });
    const bcrypt = (await import("bcryptjs")).default;
    expect(await bcrypt.compare("password123", row.passwordHash!)).toBe(false);
    expect(await bcrypt.compare("newpassword99", row.passwordHash!)).toBe(true);

    const tokenRow = await prisma.passwordResetToken.findUniqueOrThrow({
      where: { tokenHash: (await import("node:crypto")).createHash("sha256").update(token).digest("hex") },
    });
    expect(tokenRow.usedAt).not.toBeNull();
  });

  it("rejects a used, unknown, or expired token", async () => {
    const user = await createPasswordUser();
    const token = (await createPasswordResetToken({ email: user.email }))!;
    await confirmPasswordReset({ token, password: "newpassword99" });

    // Reuse.
    await expect(
      confirmPasswordReset({ token, password: "another1234" }),
    ).rejects.toThrow(PasswordResetInvalidError);

    // Unknown.
    await expect(
      confirmPasswordReset({ token: "nope", password: "another1234" }),
    ).rejects.toThrow(PasswordResetInvalidError);

    // Expired.
    const expired = (await createPasswordResetToken({ email: user.email }))!;
    const tokenHash = (await import("node:crypto"))
      .createHash("sha256")
      .update(expired)
      .digest("hex");
    await prisma.passwordResetToken.update({
      where: { tokenHash },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await expect(
      confirmPasswordReset({ token: expired, password: "another1234" }),
    ).rejects.toThrow(PasswordResetExpiredError);
  });
});