import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

/**
 * "Forgot password?" flow: the visitor submits their email, we mint a
 * single-use token, store only its SHA-256 hash (so a database leak can't be
 * replayed) and email the raw token as a link. The confirm action sets a new
 * password and consumes the token. Reset requests for emails without a
 * password account are silently ignored — the response is identical either
 * way, so the flow can't be used to discover who has an account.
 */

export const PASSWORD_RESET_TTL_MINUTES = 30;

const PASSWORD_RESET_TTL_MS = PASSWORD_RESET_TTL_MINUTES * 60 * 1000;

export class PasswordResetInvalidError extends Error {
  constructor() {
    super("That password reset link is invalid or has already been used");
    this.name = "PasswordResetInvalidError";
  }
}

export class PasswordResetExpiredError extends Error {
  constructor() {
    super("That password reset link has expired. Request a new one");
    this.name = "PasswordResetExpiredError";
  }
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Mints a fresh single-use reset token for the email. Returns null when the
 * address has no password account (unknown email, or social sign-in only) —
 * callers answer with a generic success so account existence isn't
 * disclosed. Any previous live token for the address is discarded.
 */
export async function createPasswordResetToken(input: {
  email: string;
}): Promise<string | null> {
  const normalized = normalizeEmail(input.email);
  const user = await prisma.user.findUnique({
    where: { email: normalized },
    select: { id: true, passwordHash: true },
  });
  if (!user || !user.passwordHash) {
    return null;
  }

  const token = randomBytes(32).toString("base64url");
  await prisma.passwordResetToken.deleteMany({
    where: { email: normalized, usedAt: null },
  });
  await prisma.passwordResetToken.create({
    data: {
      tokenHash: hashToken(token),
      email: normalized,
      expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS),
    },
  });
  return token;
}

export async function buildPasswordResetUrl(
  origin: string,
  token: string,
): Promise<string> {
  return `${origin}/reset-password?token=${encodeURIComponent(token)}`;
}

/**
 * Consumes the reset token and sets the new password for its email. The
 * token is marked used in the same transaction as the password update, so a
 * retry or double-click can never apply it twice. Returns the reset user (or
 * null if the account vanished between request and confirm).
 */
export async function confirmPasswordReset(input: {
  token: string;
  password: string;
}) {
  const tokenHash = hashToken(input.token);
  const row = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
  });
  if (!row || row.usedAt) {
    throw new PasswordResetInvalidError();
  }
  if (row.expiresAt < new Date()) {
    throw new PasswordResetExpiredError();
  }

  const passwordHash = await bcrypt.hash(input.password, 10);
  try {
    // Completing a reset proves the person controls the address, so it also
    // verifies it, and every existing session is ended: anyone who was already
    // signed in with the old password (or an attacker's) is signed out.
    const [user] = await prisma.$transaction([
      prisma.user.update({
        where: { email: row.email },
        data: { passwordHash, emailVerifiedAt: new Date() },
      }),
      prisma.passwordResetToken.update({
        where: { id: row.id },
        data: { usedAt: new Date() },
      }),
      prisma.session.deleteMany({ where: { user: { email: row.email } } }),
    ]);
    return user
      ? {
          id: user.id,
          email: user.email,
          name: user.name,
          activeClubId: user.activeClubId,
        }
      : null;
  } catch (error) {
    // The account may have been deleted between request and confirm.
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: unknown }).code === "P2025"
    ) {
      throw new PasswordResetInvalidError();
    }
    throw error;
  }
}
