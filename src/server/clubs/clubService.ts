import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { MembershipRole, MembershipStatus } from "@/generated/prisma/enums";

export class ClubNotFoundError extends Error {
  constructor(inviteCode: string) {
    super(`No club found for invite code: ${inviteCode}`);
    this.name = "ClubNotFoundError";
  }
}

export class ForbiddenError extends Error {
  constructor() {
    super("Only a club admin can do this");
    this.name = "ForbiddenError";
  }
}

function generateInviteCode(): string {
  return randomBytes(16).toString("hex").toUpperCase();
}

export async function createClub(input: { userId: string; name: string }) {
  let inviteCode = generateInviteCode();
  while (await prisma.club.findUnique({ where: { inviteCode } })) {
    inviteCode = generateInviteCode();
  }

  const club = await prisma.club.create({
    data: { name: input.name, inviteCode },
  });

  const membership = await prisma.membership.create({
    data: {
      userId: input.userId,
      clubId: club.id,
      role: MembershipRole.ADMIN,
      status: MembershipStatus.PENDING,
    },
  });

  return { club, membership };
}

export async function joinClub(input: { userId: string; inviteCode: string }) {
  const club = await prisma.club.findUnique({
    where: { inviteCode: input.inviteCode },
  });
  if (!club || club.deletedAt) {
    throw new ClubNotFoundError(input.inviteCode);
  }

  // A user holds at most one membership per club (unique constraint).
  // Returning the existing one keeps double-submits and stale forms from
  // surfacing a raw unique-constraint 500 to the join form.
  const existing = await prisma.membership.findUnique({
    where: { userId_clubId: { userId: input.userId, clubId: club.id } },
  });
  if (existing) {
    return existing;
  }

  return prisma.membership.create({
    data: {
      userId: input.userId,
      clubId: club.id,
      role: MembershipRole.MEMBER,
      status: MembershipStatus.PENDING,
    },
  });
}

export async function regenerateInviteCode(input: {
  clubId: string;
  requestedByUserId: string;
}) {
  const requesterMembership = await prisma.membership.findUnique({
    where: {
      userId_clubId: { userId: input.requestedByUserId, clubId: input.clubId },
    },
  });
  if (requesterMembership?.role !== MembershipRole.ADMIN) {
    throw new ForbiddenError();
  }

  let inviteCode = generateInviteCode();
  while (await prisma.club.findUnique({ where: { inviteCode } })) {
    inviteCode = generateInviteCode();
  }

  return prisma.club.update({
    where: { id: input.clubId },
    data: { inviteCode },
  });
}

export async function deleteClub(input: {
  clubId: string;
  requestedByUserId: string;
}) {
  const requesterMembership = await prisma.membership.findUnique({
    where: {
      userId_clubId: { userId: input.requestedByUserId, clubId: input.clubId },
    },
  });
  if (requesterMembership?.role !== MembershipRole.ADMIN) {
    throw new ForbiddenError();
  }

  const tournamentCount = await prisma.tournament.count({
    where: { clubId: input.clubId },
  });

  if (tournamentCount === 0) {
    await prisma.$transaction([
      prisma.membership.deleteMany({ where: { clubId: input.clubId } }),
      prisma.club.delete({ where: { id: input.clubId } }),
    ]);
    return { hard: true as const };
  }

  const club = await prisma.club.update({
    where: { id: input.clubId },
    data: { deletedAt: new Date() },
  });
  return { hard: false as const, club };
}

export async function getClubDetail(clubId: string) {
  const club = await prisma.club.findUnique({
    where: { id: clubId },
    include: { memberships: { include: { user: true } } },
  });
  if (!club) return null;

  return {
    id: club.id,
    name: club.name,
    inviteCode: club.inviteCode,
    memberships: club.memberships.map((m) => ({
      id: m.id,
      userId: m.userId,
      name: m.user.name,
      role: m.role,
      status: m.status,
      skillLevel: m.skillLevel,
    })),
  };
}
