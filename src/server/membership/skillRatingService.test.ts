import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/prisma";
import { signUp } from "@/server/auth/authService";
import {
  computeEffectiveSkill,
  rateMember,
  setAdminSkillOverride,
  clearAdminSkillOverride,
  OverrideForbiddenError,
  ForbiddenError,
  MembershipNotFoundError,
  NotActiveMemberError,
  SelfRatingError,
} from "./skillRatingService";
import { InvalidSkillLevelError, updateSkillLevel } from "@/server/onboarding/onboardingService";

/** Club + two ACTIVE members (owner with selfSkillLevel, peer). */
async function createClubWithTwoMembers(selfSkillLevel: number) {
  const club = await prisma.club.create({
    data: { name: "Rating Club", inviteCode: `RC${Math.random().toString(36).slice(2, 8).toUpperCase()}` },
  });
  const owner = await signUp({
    email: `owner-${Math.random()}@example.com`,
    password: "password123",
    name: "Owner",
  });
  const peer = await signUp({
    email: `peer-${Math.random()}@example.com`,
    password: "password123",
    name: "Peer",
  });
  const ownerMembership = await prisma.membership.create({
    data: {
      userId: owner.id,
      clubId: club.id,
      role: "ADMIN",
      status: "ACTIVE",
      skillLevel: selfSkillLevel,
      selfSkillLevel,
    },
  });
  const peerMembership = await prisma.membership.create({
    data: {
      userId: peer.id,
      clubId: club.id,
      role: "MEMBER",
      status: "ACTIVE",
      skillLevel: selfSkillLevel,
      selfSkillLevel,
    },
  });
  return { club, owner, peer, ownerMembership, peerMembership };
}

describe("computeEffectiveSkill", () => {
  it("returns nulls for no inputs", () => {
    expect(computeEffectiveSkill([])).toEqual({
      skillLevel: null,
      calculatedSkill: null,
      skillOverride: null,
      skillAverage: null,
      skillRatingCount: 0,
    });
  });

  it("rounds the average to a whole number", () => {
    expect(computeEffectiveSkill([4])).toEqual({
      skillLevel: 4,
      calculatedSkill: 4,
      skillOverride: null,
      skillAverage: 4,
      skillRatingCount: 1,
    });
    // (5 + 1 + 2) / 3 = 2.666… → 3
    expect(computeEffectiveSkill([5, 1, 2]).skillLevel).toBe(3);
    // (4 + 3 + 3 + 2) / 4 = 3 → 3
    expect(computeEffectiveSkill([4, 3, 3, 2]).skillLevel).toBe(3);
  });

  it("the admin override wins over the calculated average", () => {
    const effective = computeEffectiveSkill([2, 5, 5], 1);
    expect(effective.calculatedSkill).toBe(4);
    expect(effective.skillLevel).toBe(1);
    expect(effective.skillOverride).toBe(1);
  });
});

describe("rateMember", () => {
  it("sets the effective skill level to the average of self and peer rankings", async () => {
    const { owner, peerMembership, ownerMembership } =
      await createClubWithTwoMembers(4);

    // Owner rates the peer 2 → peer's rankings: self 4 + peer 2 = 3.
    const updated = await rateMember({
      targetMembershipId: peerMembership.id,
      requestedByUserId: owner.id,
      value: 2,
    });
    expect(updated?.skillLevel).toBe(3);
    expect(updated?.skillAverage).toBeCloseTo(3);
    expect(updated?.skillRatingCount).toBe(2);
    expect(ownerMembership.skillLevel).toBe(4); // untouched target

    const peerAfter = await prisma.membership.findUniqueOrThrow({
      where: { id: peerMembership.id },
    });
    // Self-assessment stays intact; only the effective level changed.
    expect(peerAfter.selfSkillLevel).toBe(4);
    expect(peerAfter.skillLevel).toBe(3);
  });

  it("averages multiple peer ratings and rounds", async () => {
    const { owner, peerMembership } = await createClubWithTwoMembers(5);
    const extra = await signUp({
      email: `extra-${Math.random()}@example.com`,
      password: "password123",
      name: "Extra",
    });
    await prisma.membership.create({
      data: {
        userId: extra.id,
        clubId: peerMembership.clubId,
        role: "MEMBER",
        status: "ACTIVE",
        skillLevel: 3,
        selfSkillLevel: 3,
      },
    });

    await rateMember({
      targetMembershipId: peerMembership.id,
      requestedByUserId: owner.id,
      value: 1,
    });
    // self 5 + 1 + 3 = 9 / 3 = 3
    const updated = await rateMember({
      targetMembershipId: peerMembership.id,
      requestedByUserId: extra.id,
      value: 3,
    });
    expect(updated?.skillRatingCount).toBe(3);
    expect(updated?.skillAverage).toBe(3);
    expect(updated?.skillLevel).toBe(3);
  });

  it("replaces a rater's previous rating instead of stacking", async () => {
    const { owner, peerMembership } = await createClubWithTwoMembers(3);
    await rateMember({
      targetMembershipId: peerMembership.id,
      requestedByUserId: owner.id,
      value: 1,
    });
    const updated = await rateMember({
      targetMembershipId: peerMembership.id,
      requestedByUserId: owner.id,
      value: 5,
    });
    // self 3 + one rating (5, replaced) = 4
    expect(updated?.skillLevel).toBe(4);
    expect(updated?.skillRatingCount).toBe(2);
    const rows = await prisma.skillRating.findMany({
      where: { membershipId: peerMembership.id },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].value).toBe(5);
  });

  it("rejects rating yourself", async () => {
    const { peer, peerMembership } = await createClubWithTwoMembers(3);
    await expect(
      rateMember({
        targetMembershipId: peerMembership.id,
        requestedByUserId: peer.id,
        value: 4,
      }),
    ).rejects.toThrow(SelfRatingError);
  });

  it("rejects a rater who is not an active member of the club", async () => {
    const { peerMembership } = await createClubWithTwoMembers(3);
    const outsider = await signUp({
      email: `out-${Math.random()}@example.com`,
      password: "password123",
      name: "Outsider",
    });
    await expect(
      rateMember({
        targetMembershipId: peerMembership.id,
        requestedByUserId: outsider.id,
        value: 4,
      }),
    ).rejects.toThrow(ForbiddenError);

    // A pending member of the same club is also refused.
    await prisma.membership.create({
      data: { userId: outsider.id, clubId: peerMembership.clubId },
    });
    await expect(
      rateMember({
        targetMembershipId: peerMembership.id,
        requestedByUserId: outsider.id,
        value: 4,
      }),
    ).rejects.toThrow(ForbiddenError);
  });

  it("rejects ranking a pending member", async () => {
    const { owner, peerMembership } = await createClubWithTwoMembers(3);
    const pendingUser = await signUp({
      email: `pending-${Math.random()}@example.com`,
      password: "password123",
      name: "Pending",
    });
    const pending = await prisma.membership.create({
      data: { userId: pendingUser.id, clubId: peerMembership.clubId },
    });
    await expect(
      rateMember({
        targetMembershipId: pending.id,
        requestedByUserId: owner.id,
        value: 4,
      }),
    ).rejects.toThrow(NotActiveMemberError);
  });

  it("rejects invalid rating values", async () => {
    const { owner, peerMembership } = await createClubWithTwoMembers(3);
    for (const value of [0, 6, 2.5]) {
      await expect(
        rateMember({
          targetMembershipId: peerMembership.id,
          requestedByUserId: owner.id,
          value,
        }),
      ).rejects.toThrow(InvalidSkillLevelError);
    }
  });

  it("rejects an unknown target membership", async () => {
    const { owner } = await createClubWithTwoMembers(3);
    await expect(
      rateMember({
        targetMembershipId: "nope",
        requestedByUserId: owner.id,
        value: 4,
      }),
    ).rejects.toThrow(MembershipNotFoundError);
  });
});

describe("skill-change activity events", () => {
  it("rating-driven change records SKILL_CHANGED without naming the rater", async () => {
    const { owner, peer, peerMembership } = await createClubWithTwoMembers(4);

    await rateMember({
      targetMembershipId: peerMembership.id,
      requestedByUserId: owner.id,
      value: 2,
    });

    const events = await prisma.activityEvent.findMany({
      where: { type: "SKILL_CHANGED" },
    });
    expect(events).toHaveLength(1);
    const meta = events[0].metadata as Record<string, unknown>;
    expect(meta.memberName).toBe("Peer");
    expect(meta.previousSkill).toBe(4);
    expect(meta.newSkill).toBe(3);
    expect(meta.source).toBe("RATING_RECALCULATION");
    // Rating privacy: the rater's identity is never in the event.
    expect(meta.actorName).toBeUndefined();
    expect(events[0].membershipId).toBe(peerMembership.id);
    void peer;
  });

  it("rating that leaves the rounded average unchanged records nothing", async () => {
    const { owner, peerMembership } = await createClubWithTwoMembers(3);

    // self 3 + rating 3 → average 3, unchanged.
    await rateMember({
      targetMembershipId: peerMembership.id,
      requestedByUserId: owner.id,
      value: 3,
    });

    expect(
      await prisma.activityEvent.findMany({ where: { type: "SKILL_CHANGED" } }),
    ).toHaveLength(0);
  });

  it("re-submitting the same rating records nothing (retry-safe)", async () => {
    const { owner, peerMembership } = await createClubWithTwoMembers(4);

    await rateMember({
      targetMembershipId: peerMembership.id,
      requestedByUserId: owner.id,
      value: 2,
    });
    await rateMember({
      targetMembershipId: peerMembership.id,
      requestedByUserId: owner.id,
      value: 2,
    });

    expect(
      await prisma.activityEvent.findMany({ where: { type: "SKILL_CHANGED" } }),
    ).toHaveLength(1);
  });

  it("admin club-skill edit records SKILL_CHANGED naming the admin actor", async () => {
    const { owner, joiner, membership } = await setupAdminAndMember();

    await updateSkillLevel({
      membershipId: membership.id,
      requestedByUserId: owner.id,
      skillLevel: 1,
    });

    const events = await prisma.activityEvent.findMany({
      where: { type: "SKILL_CHANGED" },
    });
    expect(events).toHaveLength(1);
    const meta = events[0].metadata as Record<string, unknown>;
    expect(meta.source).toBe("ADMIN_ADJUSTMENT");
    expect(meta.actorName).toBe("Owner");
    expect(meta.memberName).toBe("Joiner");
    expect(meta.newSkill).toBe(1);
    void joiner;
  });

  it("self-edit records SKILL_CHANGED attributed to the player", async () => {
    const { joiner, membership } = await setupAdminAndMember();

    await updateSkillLevel({
      membershipId: membership.id,
      requestedByUserId: joiner.id,
      skillLevel: 5,
    });

    const events = await prisma.activityEvent.findMany({
      where: { type: "SKILL_CHANGED" },
    });
    expect(events).toHaveLength(1);
    const meta = events[0].metadata as Record<string, unknown>;
    expect(meta.source).toBe("SELF_ADJUSTMENT");
    expect(meta.actorName).toBe("Joiner");
  });

  it("saving the same club skill value records nothing", async () => {
    const { owner, membership } = await setupAdminAndMember();

    await updateSkillLevel({
      membershipId: membership.id,
      requestedByUserId: owner.id,
      skillLevel: 3,
    });
    await updateSkillLevel({
      membershipId: membership.id,
      requestedByUserId: owner.id,
      skillLevel: 3,
    });

    expect(
      await prisma.activityEvent.findMany({ where: { type: "SKILL_CHANGED" } }),
    ).toHaveLength(0);
  });
});

/** Admin (Owner) + active member (Joiner) in one club — module scope so the
 * skill-change and override describes share it. */
async function setupAdminAndMember() {
  const club = await prisma.club.create({
    data: {
      name: "Skill Activity Club",
      inviteCode: Math.random().toString(36).slice(2, 8).toUpperCase(),
    },
  });
  const owner = await signUp({
    email: `owner-${Math.random()}@example.com`,
    password: "password123",
    name: "Owner",
  });
  const joiner = await signUp({
    email: `joiner-${Math.random()}@example.com`,
    password: "password123",
    name: "Joiner",
  });
  await prisma.membership.create({
    data: {
      userId: owner.id,
      clubId: club.id,
      role: "ADMIN",
      status: "ACTIVE",
      skillLevel: 3,
      selfSkillLevel: 3,
    },
  });
  const membership = await prisma.membership.create({
    data: {
      userId: joiner.id,
      clubId: club.id,
      role: "MEMBER",
      status: "ACTIVE",
      skillLevel: 3,
      selfSkillLevel: 3,
    },
  });
  return { club, owner, joiner, membership };
}

describe("admin override", () => {
  it("admin edit sets the override without touching the player's self-assessment", async () => {
    const { owner, membership } = await setupAdminAndMember();

    const updated = await updateSkillLevel({
      membershipId: membership.id,
      requestedByUserId: owner.id,
      skillLevel: 1,
    });

    // Effective level follows the override…
    expect(updated.skillLevel).toBe(1);
    expect(updated.skillOverride).toBe(1);
    // …and the player's own baseline is intact.
    const after = await prisma.membership.findUniqueOrThrow({
      where: { id: membership.id },
    });
    expect(after.selfSkillLevel).toBe(3);
    const meta = (await latestSkillEvent()).metadata as Record<string, unknown>;
    expect(meta.source).toBe("ADMIN_ADJUSTMENT");
    expect(meta.actorName).toBe("Owner");
  });

  it("clearing the override returns the member to the calculated level", async () => {
    const { owner, joiner, membership } = await setupAdminAndMember();
    await updateSkillLevel({
      membershipId: membership.id,
      requestedByUserId: owner.id,
      skillLevel: 1,
    });

    // Ratings make the calculated level differ from the override.
    const rater = await signUp({
      email: `rater-${Math.random()}@example.com`,
      password: "password123",
      name: "Rater",
    });
    await prisma.membership.create({
      data: {
        userId: rater.id,
        clubId: membership.clubId,
        role: "MEMBER",
        status: "ACTIVE",
        skillLevel: 5,
        selfSkillLevel: 5,
      },
    });
    await rateMember({
      targetMembershipId: membership.id,
      requestedByUserId: rater.id,
      value: 5,
    });
    // Override still wins: self 3 + rating 5 → calc 4, effective 1.
    const overridden = await prisma.membership.findUniqueOrThrow({
      where: { id: membership.id },
    });
    expect(overridden.skillLevel).toBe(1);

    await clearAdminSkillOverride({
      membershipId: membership.id,
      requestedByUserId: owner.id,
    });
    const cleared = await prisma.membership.findUniqueOrThrow({
      where: { id: membership.id },
    });
    expect(cleared.skillOverride).toBeNull();
    expect(cleared.skillLevel).toBe(4); // round((3+5)/2)
    void joiner;
  });

  it("clearing when the effective level doesn't change records no event", async () => {
    const { owner, membership } = await setupAdminAndMember();
    // Override happens to equal the calculated level (3, no ratings).
    await updateSkillLevel({
      membershipId: membership.id,
      requestedByUserId: owner.id,
      skillLevel: 3,
    });
    const countBefore = await countSkillEvents();

    await clearAdminSkillOverride({
      membershipId: membership.id,
      requestedByUserId: owner.id,
    });

    expect(await countSkillEvents()).toBe(countBefore);
  });

  it("a self-assessment change never replaces an active admin override", async () => {
    const { owner, joiner, membership } = await setupAdminAndMember();
    await updateSkillLevel({
      membershipId: membership.id,
      requestedByUserId: owner.id,
      skillLevel: 5,
    });

    const updated = await updateSkillLevel({
      membershipId: membership.id,
      requestedByUserId: joiner.id,
      skillLevel: 1,
    });

    // Effective stays at the override; the baseline changed underneath.
    expect(updated.skillLevel).toBe(5);
    expect(updated.skillOverride).toBe(5);
    const after = await prisma.membership.findUniqueOrThrow({
      where: { id: membership.id },
    });
    expect(after.selfSkillLevel).toBe(1);
  });

  it("rating under an active override leaves the effective level alone", async () => {
    const { owner, membership } = await setupAdminAndMember();
    await updateSkillLevel({
      membershipId: membership.id,
      requestedByUserId: owner.id,
      skillLevel: 2,
    });

    const updated = await rateMember({
      targetMembershipId: membership.id,
      requestedByUserId: owner.id,
      value: 5,
    });

    expect(updated.skillLevel).toBe(2); // override still wins
    expect(updated.calculatedSkill).toBe(4); // (3+5)/2
  });

  it("rejects override mutations from non-admins", async () => {
    const { joiner, membership } = await setupAdminAndMember();

    await expect(
      setAdminSkillOverride({
        membershipId: membership.id,
        requestedByUserId: joiner.id,
        value: 5,
      }),
    ).rejects.toThrow(OverrideForbiddenError);
    await expect(
      clearAdminSkillOverride({
        membershipId: membership.id,
        requestedByUserId: joiner.id,
      }),
    ).rejects.toThrow(OverrideForbiddenError);
  });

  async function countSkillEvents() {
    return prisma.activityEvent.count({ where: { type: "SKILL_CHANGED" } });
  }

  async function latestSkillEvent() {
    const events = await prisma.activityEvent.findMany({
      where: { type: "SKILL_CHANGED" },
      orderBy: { createdAt: "desc" },
      take: 1,
    });
    expect(events).toHaveLength(1);
    return events[0];
  }
});
