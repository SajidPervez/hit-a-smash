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
  constructor() {
    super("This account signs in with Google or Facebook");
    this.name = "SocialOnlyAccountError";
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
