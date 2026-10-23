import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { PublicUser } from "@/server/auth/authService";
import { confirmEmailOwnership } from "@/server/auth/emailVerification";
import {
  isEmailDeliveryConfigured,
  notifyInBackground,
  sendSignupNotification,
} from "@/server/email/emailService";

/**
 * Magic-link sign-in / sign-up.
 *
 * The user submits their email, we mint a single-use token, store only its
 * SHA-256 hash (so a database leak can't be replayed as a sign-in link) and
 * email the raw token as a link. Clicking the link consumes the token and
 * starts a session, creating the account first if the email is new — the
 * same find-or-create contract the OAuth flow uses, which makes the magic
 * link work as both sign-up and sign-in with one flow.
 */

export const MAGIC_LINK_TTL_MINUTES = 15;

const MAGIC_LINK_TTL_MS = MAGIC_LINK_TTL_MINUTES * 60 * 1000;

export class MagicLinkInvalidError extends Error {
  constructor(
    message = "That sign-in link is invalid or has already been used",
  ) {
    super(message);
    this.name = "MagicLinkInvalidError";
  }
}

export class MagicLinkExpiredError extends Error {
  constructor(message = "That sign-in link has expired. Request a new one") {
    super(message);
    this.name = "MagicLinkExpiredError";
  }
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isMagicLinkEnabled(): boolean {
  // In production the magic link only appears when Resend is configured;
  // locally (next dev) it always shows and falls back to a printed dev link
  // so the flow stays testable without email credentials.
  return isEmailDeliveryConfigured() || process.env.NODE_ENV !== "production";
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Mints a fresh single-use token for the email. Any previous live token for
 * the same address is discarded, so exactly one link works at a time.
 */
export async function createMagicLinkToken(
  email: string,
): Promise<{ token: string; expiresAt: Date }> {
  const normalized = normalizeEmail(email);
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + MAGIC_LINK_TTL_MS);

  await prisma.magicLinkToken.deleteMany({ where: { email: normalized } });
  await prisma.magicLinkToken.create({
    data: { tokenHash: hashToken(token), email: normalized, expiresAt },
  });

  return { token, expiresAt };
}

/** Absolute verify URL embedded in the email. */
export function buildMagicLinkUrl(
  origin: string,
  token: string,
  next?: string,
): string {
  const url = new URL("/api/auth/magic-link/verify", origin);
  url.searchParams.set("token", token);
  if (next && next !== "/") {
    url.searchParams.set("next", next);
  }
  return url.toString();
}

/**
 * Consumes a token: returns the email it was issued for, or throws. Single
 * use is enforced with a conditional claim update so two concurrent clicks
 * of the same link can't both sign in.
 */
export async function consumeMagicLinkToken(token: string): Promise<string> {
  const record = await prisma.magicLinkToken.findUnique({
    where: { tokenHash: hashToken(token.trim()) },
  });
  if (!record || record.usedAt) {
    throw new MagicLinkInvalidError();
  }
  if (record.expiresAt < new Date()) {
    throw new MagicLinkExpiredError();
  }

  const claimed = await prisma.magicLinkToken.updateMany({
    where: { id: record.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (claimed.count === 0) {
    throw new MagicLinkInvalidError();
  }

  return record.email;
}

/** Display name derived from the email for brand-new magic-link accounts. */
export function nameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? "";
  const words = local
    .split(/[._\-+]+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1));
  return words.join(" ").trim() || "Player";
}

/** Finds the account by email, or creates one with no password. */
export async function findOrCreateMagicUser(
  email: string,
): Promise<PublicUser> {
  const normalized = normalizeEmail(email);
  const existing = await prisma.user.findUnique({
    where: { email: normalized },
  });
  if (existing) {
    // The emailed link was clicked, so the caller owns this address. If the
    // account was created by password signup without proving that, evict the
    // creator (see confirmEmailOwnership).
    await confirmEmailOwnership(existing);
    return {
      id: existing.id,
      email: existing.email,
      name: existing.name,
      activeClubId: existing.activeClubId,
    };
  }

  const user = await prisma.user.create({
    data: {
      email: normalized,
      name: nameFromEmail(normalized),
      // No passwordHash: this account signs in via the emailed link.
      passwordHash: null,
      emailVerifiedAt: new Date(),
    },
  });

  // First-time magic-link sign-in creates an account — notify the site owner
  // the same way a password signup does (best-effort, after the response).
  notifyInBackground(() =>
    sendSignupNotification({ name: user.name, email: user.email }),
  );

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    activeClubId: user.activeClubId,
  };
}
