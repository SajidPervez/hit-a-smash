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
