import { prisma } from "@/lib/prisma";
import { MembershipStatus } from "@/generated/prisma/enums";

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

export async function submitSkillLevel(input: {
  membershipId: string;
  userId: string;
  skillLevel: number;
}) {
  const membership = await prisma.membership.findUnique({
    where: { id: input.membershipId },
  });
  if (!membership || membership.userId !== input.userId) {
    throw new ForbiddenError();
  }

  if (
    !Number.isInteger(input.skillLevel) ||
    input.skillLevel < 1 ||
    input.skillLevel > 5
  ) {
    throw new InvalidSkillLevelError(input.skillLevel);
  }

  return prisma.membership.update({
    where: { id: input.membershipId },
    data: {
      skillLevel: input.skillLevel,
      status: MembershipStatus.ACTIVE,
    },
  });
}
