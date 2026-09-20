import { prisma } from "@/lib/prisma";
import { MembershipRole, MembershipStatus } from "@/generated/prisma/enums";

export class NotAMemberError extends Error {
  constructor(userId: string, clubId: string) {
    super(`User ${userId} is not a member of club ${clubId}`);
    this.name = "NotAMemberError";
  }
}

export class ForbiddenError extends Error {
  constructor() {
    super("Only a club admin can do this");
    this.name = "ForbiddenError";
  }
}

export class MembershipNotFoundError extends Error {
  constructor(membershipId: string) {
    super(`No membership found with id: ${membershipId}`);
    this.name = "MembershipNotFoundError";
  }
}

export class NotActiveMemberError extends Error {
  constructor() {
    super("Only an active member can be promoted to admin");
    this.name = "NotActiveMemberError";
  }
}

export class CannotRemoveAdminError extends Error {
  constructor() {
    super("Admins can't be removed or leave a club in this version");
    this.name = "CannotRemoveAdminError";
  }
}

export async function requireActiveClubMembership(input: {
  userId: string;
  clubId: string;
}) {
  const membership = await prisma.membership.findUnique({
    where: { userId_clubId: input },
  });
  if (!membership || membership.status !== MembershipStatus.ACTIVE) {
    throw new NotAMemberError(input.userId, input.clubId);
  }
  return membership;
}

export async function listClubsForUser(userId: string) {
  const memberships = await prisma.membership.findMany({
    where: {
      userId,
      status: { not: MembershipStatus.REMOVED },
      club: { deletedAt: null },
    },
    include: { club: true },
    // Postgres gives no row-order guarantee without ORDER BY. Callers that
    // fall back to clubs[0] (getEffectiveActiveClub, profile/home pages)
    // need a stable "first club joined" order, not whatever order a given
    // query plan happens to return.
    orderBy: { createdAt: "asc" },
  });
  return memberships.map((m) => ({
    ...m.club,
    membershipId: m.id,
    role: m.role,
    status: m.status,
    skillLevel: m.skillLevel,
  }));
}

/**
 * The club nav/home should treat as "current" for a user: their explicitly
 * chosen active club if they're still a member of it, otherwise their first
 * club. Returns null if the user has no clubs.
 */
export async function getEffectiveActiveClub(
  userId: string,
  preferredClubId?: string | null,
) {
  const clubs = await listClubsForUser(userId);
  if (clubs.length === 0) return null;
  return clubs.find((c) => c.id === preferredClubId) ?? clubs[0];
}

/** Marks `clubId` as the user's active club if it isn't already.
 * The where-clause must match NULL active clubs explicitly: SQL `<>`
 * comparisons exclude NULL rows, which would leave users whose active
 * club was never set stuck on the first-club fallback forever. */
export async function ensureActiveClub(userId: string, clubId: string) {
  await prisma.user.updateMany({
    where: {
      id: userId,
      OR: [{ activeClubId: null }, { activeClubId: { not: clubId } }],
    },
    data: { activeClubId: clubId },
  });
}

export async function switchActiveClub(input: {
  userId: string;
  clubId: string;
}) {
  const membership = await prisma.membership.findUnique({
    where: { userId_clubId: { userId: input.userId, clubId: input.clubId } },
  });
  if (!membership || membership.status === MembershipStatus.REMOVED) {
    throw new NotAMemberError(input.userId, input.clubId);
  }

  return prisma.user.update({
    where: { id: input.userId },
    data: { activeClubId: input.clubId },
  });
}

export async function promoteToAdmin(input: {
  clubId: string;
  membershipId: string;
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

  const target = await prisma.membership.findUnique({
    where: { id: input.membershipId },
  });
  if (!target || target.clubId !== input.clubId) {
    throw new MembershipNotFoundError(input.membershipId);
  }
  if (target.status !== MembershipStatus.ACTIVE) {
    throw new NotActiveMemberError();
  }

  return prisma.membership.update({
    where: { id: input.membershipId },
    data: { role: MembershipRole.ADMIN },
  });
}

export async function removeMember(input: {
  clubId: string;
  membershipId: string;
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

  const target = await prisma.membership.findUnique({
    where: { id: input.membershipId },
  });
  if (!target || target.clubId !== input.clubId) {
    throw new MembershipNotFoundError(input.membershipId);
  }

  return removeMembership(target);
}

export async function leaveClub(input: { userId: string; clubId: string }) {
  const membership = await prisma.membership.findUnique({
    where: { userId_clubId: { userId: input.userId, clubId: input.clubId } },
  });
  if (!membership || membership.status === MembershipStatus.REMOVED) {
    throw new NotAMemberError(input.userId, input.clubId);
  }

  return removeMembership(membership);
}

async function removeMembership(membership: { id: string; role: MembershipRole }) {
  if (membership.role === MembershipRole.ADMIN) {
    throw new CannotRemoveAdminError();
  }

  return prisma.membership.update({
    where: { id: membership.id },
    data: { status: MembershipStatus.REMOVED },
  });
}
