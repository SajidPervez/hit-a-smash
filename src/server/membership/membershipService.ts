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

export async function listClubsForUser(userId: string) {
  const memberships = await prisma.membership.findMany({
    where: {
      userId,
      status: { not: MembershipStatus.REMOVED },
      club: { deletedAt: null },
    },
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
