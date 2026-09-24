import { prisma } from "@/lib/prisma";
import { MembershipRole, MembershipStatus } from "@/generated/prisma/enums";

export class InvalidSkillLevelError extends Error {
  constructor(skillLevel: number) {
    super(`Skill level must be an integer between 1 and 5, got ${skillLevel}`);
    this.name = "InvalidSkillLevelError";
  }
}

export class ForbiddenError extends Error {
  constructor() {
    super("You do not have access to this membership");
    this.name = "ForbiddenError";
  }
}

export class NotActiveMemberError extends Error {
  constructor() {
    super("Only an active member's skill level can be updated this way");
    this.name = "NotActiveMemberError";
  }
}

function assertValidSkillLevel(skillLevel: number) {
  if (
    !Number.isInteger(skillLevel) ||
    skillLevel < 1 ||
    skillLevel > 5
  ) {
    throw new InvalidSkillLevelError(skillLevel);
  }
}

export async function submitSkillLevel(input: {
  membershipId: string;
  userId: string;
  skillLevel: number;
}) {
  const membership = await prisma.membership.findUnique({
    where: { id: input.membershipId },
  });
  if (
    !membership ||
    membership.userId !== input.userId ||
    membership.status !== MembershipStatus.PENDING
  ) {
    throw new ForbiddenError();
  }

  assertValidSkillLevel(input.skillLevel);

  return prisma.membership.update({
    where: { id: input.membershipId },
    data: {
      skillLevel: input.skillLevel,
      status: MembershipStatus.ACTIVE,
    },
  });
}

export async function updateSkillLevel(input: {
  membershipId: string;
  requestedByUserId: string;
  skillLevel: number;
}) {
  const membership = await prisma.membership.findUnique({
    where: { id: input.membershipId },
  });
  if (!membership) {
    throw new ForbiddenError();
  }

  const isSelf = membership.userId === input.requestedByUserId;
  if (!isSelf) {
    const requesterMembership = await prisma.membership.findUnique({
      where: {
        userId_clubId: {
          userId: input.requestedByUserId,
          clubId: membership.clubId,
        },
      },
    });
    if (requesterMembership?.role !== MembershipRole.ADMIN) {
      throw new ForbiddenError();
    }
  }

  if (membership.status !== MembershipStatus.ACTIVE) {
    throw new NotActiveMemberError();
  }

  assertValidSkillLevel(input.skillLevel);

  return prisma.membership.update({
    where: { id: input.membershipId },
    data: { skillLevel: input.skillLevel },
  });
}

/**
 * Marks the one-time dashboard spotlight tour as seen (finished or skipped).
 * Once per person — stored on the User, not per membership, since the tour
 * teaches the same dashboard layout no matter which club it runs in.
 */
export async function completeOnboardingTour(input: { userId: string }) {
  const user = await prisma.user.findUnique({
    where: { id: input.userId },
    select: { id: true, tourCompletedAt: true },
  });
  if (!user) {
    throw new ForbiddenError();
  }
  if (user.tourCompletedAt) {
    return user;
  }
  return prisma.user.update({
    where: { id: input.userId },
    data: { tourCompletedAt: new Date() },
    select: { id: true, tourCompletedAt: true },
  });
}

export async function hasCompletedOnboardingTour(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { tourCompletedAt: true },
  });
  return user?.tourCompletedAt != null;
}

/**
 * Hides the admin setup checklist on one club's dashboard. Per membership —
 * recruiting a crew is per-club work, so each club's checklist is its own.
 */
export async function dismissSetupChecklist(input: {
  membershipId: string;
  userId: string;
}) {
  const membership = await prisma.membership.findUnique({
    where: { id: input.membershipId },
  });
  if (!membership || membership.userId !== input.userId) {
    throw new ForbiddenError();
  }
  if (membership.setupChecklistDismissedAt) {
    return membership;
  }
  return prisma.membership.update({
    where: { id: input.membershipId },
    data: { setupChecklistDismissedAt: new Date() },
  });
}
