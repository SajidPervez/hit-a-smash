import { prisma } from "@/lib/prisma";

export class NotAMemberError extends Error {
  constructor(userId: string, clubId: string) {
    super(`User ${userId} is not a member of club ${clubId}`);
    this.name = "NotAMemberError";
  }
}

export async function listClubsForUser(userId: string) {
  const memberships = await prisma.membership.findMany({
    where: { userId },
    include: { club: true },
  });
  return memberships.map((m) => ({
    ...m.club,
    membershipId: m.id,
    role: m.role,
    status: m.status,
  }));
}

export async function switchActiveClub(input: {
  userId: string;
  clubId: string;
}) {
  const membership = await prisma.membership.findUnique({
    where: { userId_clubId: { userId: input.userId, clubId: input.clubId } },
  });
  if (!membership) {
    throw new NotAMemberError(input.userId, input.clubId);
  }

  return prisma.user.update({
    where: { id: input.userId },
    data: { activeClubId: input.clubId },
  });
}
