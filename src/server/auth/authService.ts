import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

export type PublicUser = {
  id: string;
  email: string;
  name: string;
  activeClubId: string | null;
};

export class DuplicateEmailError extends Error {
  constructor() {
    super("Email already in use");
    this.name = "DuplicateEmailError";
  }
}

export class InvalidCredentialsError extends Error {
  constructor() {
    super("Invalid email or password");
    this.name = "InvalidCredentialsError";
  }
}

export class SocialOnlyAccountError extends Error {
  constructor(message = "This account signs in with Google") {
    super(message);
    this.name = "SocialOnlyAccountError";
  }
}

export class PasswordConfirmationError extends Error {
  constructor(message = "Current password is incorrect") {
    super(message);
    this.name = "PasswordConfirmationError";
  }
}

/**
 * Emails are stored lowercase, but accounts created before that was enforced
 * may hold the address as it was typed. Google sign-in, magic links and
 * password reset all look accounts up lowercase, so a mixed-case password
 * account was invisible to them (and signing up twice with different casing
 * produced two accounts). Look up the address as typed first, then lowercase.
 */
async function findUserByEmail(rawEmail: string) {
  const typed = rawEmail.trim();
  const exact = await prisma.user.findUnique({ where: { email: typed } });
  if (exact) return exact;
  const lower = typed.toLowerCase();
  return lower === typed
    ? null
    : prisma.user.findUnique({ where: { email: lower } });
}

export async function signUp(input: {
  email: string;
  password: string;
  name: string;
}): Promise<PublicUser> {
  const email = input.email.trim().toLowerCase();
  const existing = await findUserByEmail(email);
  if (existing) {
    await bcrypt.hash(input.password, 10);
    throw new DuplicateEmailError();
  }

  const passwordHash = await bcrypt.hash(input.password, 10);

  // emailVerifiedAt stays null: signing up with a password doesn't prove the
  // person owns the address (see confirmEmailOwnership).
  const user = await prisma.user.create({
    data: {
      email,
      name: input.name.trim(),
      passwordHash,
    },
  });

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    activeClubId: user.activeClubId,
  };
}

export async function logIn(input: {
  email: string;
  password: string;
}): Promise<PublicUser> {
  const user = await findUserByEmail(input.email);
  if (!user) {
    throw new InvalidCredentialsError();
  }
  if (!user.passwordHash) {
    throw new SocialOnlyAccountError();
  }

  const passwordMatches = await bcrypt.compare(
    input.password,
    user.passwordHash,
  );
  if (!passwordMatches) {
    throw new InvalidCredentialsError();
  }

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    activeClubId: user.activeClubId,
  };
}

function toPublicUser(user: {
  id: string;
  email: string;
  name: string;
  activeClubId: string | null;
}): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    activeClubId: user.activeClubId,
  };
}

/**
 * Update the signed-in user's own name and/or email. Changing the email is
 * the sensitive path: it re-authenticates the user with their current
 * password (and is refused outright for social sign-in accounts, which have
 * no password to confirm with).
 */
export async function updateProfile(input: {
  userId: string;
  name: string;
  email: string;
  currentPassword?: string;
  /** The caller's own session, kept when other sessions are ended on an email change. */
  currentSessionToken?: string;
}): Promise<PublicUser> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: input.userId },
  });

  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const data: { name?: string; email?: string; emailVerifiedAt?: null } = {};
  if (name && name !== user.name) {
    data.name = name;
  }

  // Compared lowercase so re-submitting the same address (stored as typed on
  // an older account) isn't treated as a change.
  const emailChanged = email !== user.email.toLowerCase();
  if (emailChanged) {
    if (!user.passwordHash) {
      throw new SocialOnlyAccountError(
        "Email can't be changed on an account that signs in with Google",
      );
    }
    if (!input.currentPassword) {
      throw new PasswordConfirmationError(
        "Current password is required to change your email",
      );
    }

    const passwordMatches = await bcrypt.compare(
      input.currentPassword,
      user.passwordHash,
    );
    if (!passwordMatches) {
      throw new PasswordConfirmationError();
    }

    const existing = await findUserByEmail(email);
    if (existing && existing.id !== user.id) {
      throw new DuplicateEmailError();
    }
    data.email = email;
    // The new address hasn't been proven to belong to this person.
    data.emailVerifiedAt = null;
  }

  if (Object.keys(data).length === 0) {
    return toPublicUser(user);
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data,
  });
  if (emailChanged) {
    // Sign out every other device: a session that was open under the old
    // address shouldn't keep working under the new one.
    await prisma.session.deleteMany({
      where: {
        userId: user.id,
        ...(input.currentSessionToken
          ? { NOT: { token: input.currentSessionToken } }
          : {}),
      },
    });
  }
  return toPublicUser(updated);
}
