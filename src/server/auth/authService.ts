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
  constructor(message = "This account signs in with Google or Facebook") {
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

export async function signUp(input: {
  email: string;
  password: string;
  name: string;
}): Promise<PublicUser> {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
  });
  if (existing) {
    await bcrypt.hash(input.password, 10);
    throw new DuplicateEmailError();
  }

  const passwordHash = await bcrypt.hash(input.password, 10);

  const user = await prisma.user.create({
    data: {
      email: input.email,
      name: input.name,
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
  const user = await prisma.user.findUnique({
    where: { email: input.email },
  });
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
}): Promise<PublicUser> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: input.userId },
  });

  const name = input.name.trim();
  const email = input.email.trim();
  const data: { name?: string; email?: string } = {};
  if (name && name !== user.name) {
    data.name = name;
  }

  if (email !== user.email) {
    if (!user.passwordHash) {
      throw new SocialOnlyAccountError(
        "Email can't be changed on an account that signs in with Google or Facebook",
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

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new DuplicateEmailError();
    }
    data.email = email;
  }

  if (Object.keys(data).length === 0) {
    return toPublicUser(user);
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data,
  });
  return toPublicUser(updated);
}
