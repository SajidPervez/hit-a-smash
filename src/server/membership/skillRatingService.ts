import { prisma } from "@/lib/prisma";
import { MembershipRole, MembershipStatus } from "@/generated/prisma/enums";
import { InvalidSkillLevelError } from "@/server/onboarding/onboardingService";
import { upsertSkillChangedActivity } from "@/server/activity/activityService";

export class MembershipNotFoundError extends Error {
  constructor() {
    super("Member not found");
    this.name = "MembershipNotFoundError";
  }
}

export class ForbiddenError extends Error {
  constructor() {
    super("Only an active member of this club can rank other members");
    this.name = "ForbiddenError";
  }
}

export class SelfRatingError extends Error {
  constructor() {
    super("You can't rank your own skill level here — edit it instead");
    this.name = "SelfRatingError";
  }
}

export class NotActiveMemberError extends Error {
  constructor() {
    super("Only an active member can be ranked");
    this.name = "NotActiveMemberError";
  }
}

export type EffectiveSkill = {
  /** Whole-number skill level (average of all rankings, rounded). */
  skillLevel: number | null;
  /** Unrounded average across every ranking, for display. */
  skillAverage: number | null;
  /** How many rankings contributed (self-assessment + peer ratings). */
  skillRatingCount: number;
};

/**
 * The calculated club skill is the average of every rating the member has —
 * their own self-assessment plus each member rating — rounded to a whole
 * number. When an admin override is set it wins: the effective level is the
 * override and the calculated value is shown for context.
 */
export function computeEffectiveSkill(
  inputs: number[],
  override: number | null = null,
): EffectiveSkill & { calculatedSkill: number | null; skillOverride: number | null } {
  const calculated =
    inputs.length === 0
      ? null
      : Math.round(
          inputs.reduce((total, value) => total + value, 0) / inputs.length,
        );
  return {
    skillLevel: override ?? calculated,
    calculatedSkill: calculated,
    skillOverride: override,
    skillAverage:
      inputs.length === 0
        ? null
        : inputs.reduce((total, value) => total + value, 0) / inputs.length,
    skillRatingCount: inputs.length,
  };
}

/**
 * Recomputes a membership's effective skillLevel from its admin override (if
 * any), self-assessment, and every rating it has received. Returns the
 * previous level alongside the recomputed values so callers can detect an
 * actual change. Throws on an unknown membership.
 */
export async function recomputeEffectiveSkillLevel(
  membershipId: string,
): Promise<
  EffectiveSkill & {
    id: string;
    calculatedSkill: number | null;
    skillOverride: number | null;
    /** The effective level before this recompute, for change detection. */
    previousSkillLevel: number | null;
  }
> {
  const membership = await prisma.membership.findUnique({
    where: { id: membershipId },
    include: { skillRatingsReceived: { select: { value: true } } },
  });
  if (!membership) {
    throw new MembershipNotFoundError();
  }
  const previousSkillLevel = membership.skillLevel;

  const inputs = [
    membership.selfSkillLevel,
    ...membership.skillRatingsReceived.map((rating) => rating.value),
  ].filter((value): value is number => typeof value === "number");

  const effective = computeEffectiveSkill(inputs, membership.skillOverride);
  await prisma.membership.update({
    where: { id: membershipId },
    data: { skillLevel: effective.skillLevel },
  });
  return {
    id: membershipId,
    previousSkillLevel,
    ...effective,
  };
}

/**
 * Upserts the requester's peer ranking of another member of the same club and
 * recomputes the target's effective skill level. Raters and targets must be
 * active members; a member can't rank themselves (they edit their own level).
 */
export async function rateMember(input: {
  targetMembershipId: string;
  requestedByUserId: string;
  value: number;
}) {
  if (!Number.isInteger(input.value) || input.value < 1 || input.value > 5) {
    throw new InvalidSkillLevelError(input.value);
  }

  const target = await prisma.membership.findUnique({
    where: { id: input.targetMembershipId },
  });
  if (!target) throw new MembershipNotFoundError();

  const rater = await prisma.membership.findUnique({
    where: {
      userId_clubId: {
        userId: input.requestedByUserId,
        clubId: target.clubId,
      },
    },
  });
  if (!rater || rater.status !== MembershipStatus.ACTIVE) {
    throw new ForbiddenError();
  }
  if (rater.id === target.id) {
    throw new SelfRatingError();
  }
  if (target.status !== MembershipStatus.ACTIVE) {
    throw new NotActiveMemberError();
  }

  await prisma.skillRating.upsert({
    where: {
      membershipId_ratedByMembershipId: {
        membershipId: target.id,
        ratedByMembershipId: rater.id,
      },
    },
    create: {
      membershipId: target.id,
      ratedByMembershipId: rater.id,
      value: input.value,
    },
    update: { value: input.value },
  });

  const recomputed = await recomputeEffectiveSkillLevel(target.id);

  // Activity event only when the effective club skill actually moved —
  // same-value retries and ratings that don't shift the rounded average
  // record nothing. Rating-driven changes never name the rater (ratings are
  // private; only the aggregate is visible).
  if (recomputed.previousSkillLevel !== recomputed.skillLevel) {
    const targetUser = await prisma.user.findUniqueOrThrow({
      where: { id: target.userId },
      select: { name: true },
    });
    await upsertSkillChangedActivity(prisma, {
      clubId: target.clubId,
      membershipId: target.id,
      memberName: targetUser.name,
      previousSkill: recomputed.previousSkillLevel,
      newSkill: recomputed.skillLevel!,
      source: "RATING_RECALCULATION",
      actorName: null,
    });
  }

  return recomputed;
}

/** The requester's current peer rating of a member, if any. */
export async function getRatingByRater(input: {
  targetMembershipId: string;
  raterMembershipId: string;
}) {
  return prisma.skillRating.findUnique({
    where: {
      membershipId_ratedByMembershipId: {
        membershipId: input.targetMembershipId,
        ratedByMembershipId: input.raterMembershipId,
      },
    },
  });
}

async function requireClubAdmin(clubId: string, userId: string) {
  const membership = await prisma.membership.findUnique({
    where: { userId_clubId: { userId, clubId } },
  });
  if (
    membership?.role !== MembershipRole.ADMIN ||
    membership.status !== MembershipStatus.ACTIVE
  ) {
    throw new OverrideForbiddenError();
  }
  return membership;
}

export class OverrideForbiddenError extends Error {
  constructor() {
    super("Only an active club admin can manage club skill overrides");
    this.name = "OverrideForbiddenError";
  }
}

/**
 * Sets (or replaces) the admin override of a member's club skill. Admin-only;
 * the effective level becomes the override regardless of the calculated
 * average, and a SKILL_CHANGED activity is recorded when the effective level
 * actually moves.
 */
export async function setAdminSkillOverride(input: {
  membershipId: string;
  requestedByUserId: string;
  value: number;
}) {
  if (!Number.isInteger(input.value) || input.value < 1 || input.value > 5) {
    throw new InvalidSkillLevelError(input.value);
  }

  const target = await prisma.membership.findUnique({
    where: { id: input.membershipId },
  });
  if (!target) throw new MembershipNotFoundError();
  await requireClubAdmin(target.clubId, input.requestedByUserId);
  if (target.status !== MembershipStatus.ACTIVE) {
    throw new NotActiveMemberError();
  }

  await prisma.membership.update({
    where: { id: target.id },
    data: { skillOverride: input.value },
  });
  const recomputed = await recomputeEffectiveSkillLevel(target.id);

  if (recomputed.previousSkillLevel !== recomputed.skillLevel) {
    const [targetUser, actorUser] = await Promise.all([
      prisma.user.findUniqueOrThrow({
        where: { id: target.userId },
        select: { name: true },
      }),
      prisma.user.findUniqueOrThrow({
        where: { id: input.requestedByUserId },
        select: { name: true },
      }),
    ]);
    await upsertSkillChangedActivity(prisma, {
      clubId: target.clubId,
      membershipId: target.id,
      memberName: targetUser.name,
      previousSkill: recomputed.previousSkillLevel,
      newSkill: recomputed.skillLevel!,
      source: "ADMIN_ADJUSTMENT",
      actorName: actorUser.name,
    });
  }

  return recomputed;
}

/**
 * Removes the admin override, returning the member to their calculated club
 * skill (average of self-assessment and member ratings, rounded). Admin-only;
 * a SKILL_CHANGED activity is recorded when the effective level moves.
 */
export async function clearAdminSkillOverride(input: {
  membershipId: string;
  requestedByUserId: string;
}) {
  const target = await prisma.membership.findUnique({
    where: { id: input.membershipId },
  });
  if (!target) throw new MembershipNotFoundError();
  await requireClubAdmin(target.clubId, input.requestedByUserId);

  await prisma.membership.update({
    where: { id: target.id },
    data: { skillOverride: null },
  });
  const recomputed = await recomputeEffectiveSkillLevel(target.id);

  if (recomputed.previousSkillLevel !== recomputed.skillLevel) {
    const [targetUser, actorUser] = await Promise.all([
      prisma.user.findUniqueOrThrow({
        where: { id: target.userId },
        select: { name: true },
      }),
      prisma.user.findUniqueOrThrow({
        where: { id: input.requestedByUserId },
        select: { name: true },
      }),
    ]);
    await upsertSkillChangedActivity(prisma, {
      clubId: target.clubId,
      membershipId: target.id,
      memberName: targetUser.name,
      previousSkill: recomputed.previousSkillLevel,
      newSkill: recomputed.skillLevel!,
      source: "ADMIN_ADJUSTMENT",
      actorName: actorUser.name,
    });
  }

  return recomputed;
}
