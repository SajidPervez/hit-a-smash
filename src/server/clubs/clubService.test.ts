import { describe, it, expect } from "vitest";
import {
  createClub,
  joinClub,
  getClubDetail,
  regenerateInviteCode,
  deleteClub,
  ClubNotFoundError,
  ForbiddenError,
  INVITE_CODE_PATTERN,
} from "./clubService";
import { listClubsForUser } from "@/server/membership/membershipService";
import { signUp } from "@/server/auth/authService";
import { submitSkillLevel } from "@/server/onboarding/onboardingService";
import { createTournament } from "@/server/tournaments/tournamentService";
import { prisma } from "@/lib/prisma";

describe("createClub", () => {
  it("makes the creator an admin and generates a unique invite code", async () => {
    const owner = await signUp({
      email: "owner@example.com",
      password: "password123",
      name: "Owner",
    });

    const { club, membership } = await createClub({
      userId: owner.id,
      name: "Smashville Badminton",
    });

    expect(club.name).toBe("Smashville Badminton");
    expect(club.inviteCode).toMatch(INVITE_CODE_PATTERN);
    expect(membership.role).toBe("ADMIN");
    expect(membership.userId).toBe(owner.id);
    expect(membership.clubId).toBe(club.id);
  });

  it("generates distinct invite codes for different clubs", async () => {
    const owner = await signUp({
      email: "owner-codes@example.com",
      password: "password123",
      name: "Owner",
    });

    const { club: clubA } = await createClub({
      userId: owner.id,
      name: "Club A",
    });
    const { club: clubB } = await createClub({
      userId: owner.id,
      name: "Club B",
    });

    expect(clubA.inviteCode).not.toBe(clubB.inviteCode);
  });
});

describe("joinClub", () => {
  it("adds a pending member when the invite code is valid", async () => {
    const owner = await signUp({
      email: "owner2@example.com",
      password: "password123",
      name: "Owner",
    });
    const { club } = await createClub({ userId: owner.id, name: "Club A" });

    const joiner = await signUp({
      email: "joiner@example.com",
      password: "password123",
      name: "Joiner",
    });

    const membership = await joinClub({
      userId: joiner.id,
      inviteCode: club.inviteCode,
    });

    expect(membership.clubId).toBe(club.id);
    expect(membership.userId).toBe(joiner.id);
    expect(membership.role).toBe("MEMBER");
    expect(membership.status).toBe("PENDING");
  });

  it("rejects joining with an invalid invite code", async () => {
    const joiner = await signUp({
      email: "joiner2@example.com",
      password: "password123",
      name: "Joiner",
    });

    await expect(
      joinClub({ userId: joiner.id, inviteCode: "NOTREAL" }),
    ).rejects.toThrow(ClubNotFoundError);
  });

  it("joins with a lowercase or padded invite code", async () => {
    const owner = await signUp({
      email: "owner-case@example.com",
      password: "password123",
      name: "Owner",
    });
    const { club } = await createClub({ userId: owner.id, name: "Club Case" });

    const joiner = await signUp({
      email: "joiner-case@example.com",
      password: "password123",
      name: "Joiner",
    });

    const membership = await joinClub({
      userId: joiner.id,
      inviteCode: `  ${club.inviteCode.toLowerCase()}  `,
    });

    expect(membership.clubId).toBe(club.id);
  });

  it("returns the existing membership when the user joins twice", async () => {
    const owner = await signUp({
      email: "owner3@example.com",
      password: "password123",
      name: "Owner",
    });
    const { club } = await createClub({ userId: owner.id, name: "Club C" });

    const joiner = await signUp({
      email: "rejoiner@example.com",
      password: "password123",
      name: "Rejoiner",
    });

    const first = await joinClub({
      userId: joiner.id,
      inviteCode: club.inviteCode,
    });
    const second = await joinClub({
      userId: joiner.id,
      inviteCode: club.inviteCode,
    });

    // Double-submits and stale forms must not surface a unique-constraint
    // 500 — rejoining resolves to the same single membership.
    expect(second.id).toBe(first.id);
    expect(second.status).toBe("PENDING");
    const count = await prisma.membership.count({
      where: { userId: joiner.id, clubId: club.id },
    });
    expect(count).toBe(1);
  });
});

describe("getClubDetail", () => {
  it("returns the club with its members' roles, statuses, and skill levels", async () => {
    const owner = await signUp({
      email: "detail-owner@example.com",
      password: "password123",
      name: "Owner",
    });
    const { club, membership: ownerMembership } = await createClub({
      userId: owner.id,
      name: "Detail Club",
    });
    await submitSkillLevel({
      membershipId: ownerMembership.id,
      userId: owner.id,
      skillLevel: 4,
    });

    const joiner = await signUp({
      email: "detail-joiner@example.com",
      password: "password123",
      name: "Joiner",
    });
    await joinClub({ userId: joiner.id, inviteCode: club.inviteCode });

    const detail = await getClubDetail(club.id);

    expect(detail).toMatchObject({ id: club.id, name: "Detail Club" });
    expect(detail!.memberships).toHaveLength(2);
    const ownerRow = detail!.memberships.find((m) => m.userId === owner.id)!;
    expect(ownerRow).toMatchObject({
      name: "Owner",
      role: "ADMIN",
      status: "ACTIVE",
      skillLevel: 4,
    });
    const joinerRow = detail!.memberships.find((m) => m.userId === joiner.id)!;
    expect(joinerRow).toMatchObject({
      name: "Joiner",
      role: "MEMBER",
      status: "PENDING",
    });
  });

  it("returns null for an unknown club id", async () => {
    expect(await getClubDetail("nope")).toBeNull();
  });
});

describe("regenerateInviteCode", () => {
  it("issues a new invite code that stops the old one from working", async () => {
    const owner = await signUp({
      email: "regen-owner@example.com",
      password: "password123",
      name: "Owner",
    });
    const { club } = await createClub({ userId: owner.id, name: "Club A" });
    const oldCode = club.inviteCode;

    const updated = await regenerateInviteCode({
      clubId: club.id,
      requestedByUserId: owner.id,
    });

    expect(updated.inviteCode).toBeTruthy();
    expect(updated.inviteCode).not.toBe(oldCode);

    const joiner = await signUp({
      email: "regen-joiner@example.com",
      password: "password123",
      name: "Joiner",
    });
    await expect(
      joinClub({ userId: joiner.id, inviteCode: oldCode }),
    ).rejects.toThrow(ClubNotFoundError);

    await expect(
      joinClub({ userId: joiner.id, inviteCode: updated.inviteCode }),
    ).resolves.toBeTruthy();
  });

  it("rejects regeneration when the requester is not an admin", async () => {
    const owner = await signUp({
      email: "regen-owner2@example.com",
      password: "password123",
      name: "Owner",
    });
    const { club } = await createClub({ userId: owner.id, name: "Club A" });
    const member = await signUp({
      email: "regen-member@example.com",
      password: "password123",
      name: "Member",
    });
    await joinClub({ userId: member.id, inviteCode: club.inviteCode });

    await expect(
      regenerateInviteCode({
        clubId: club.id,
        requestedByUserId: member.id,
      }),
    ).rejects.toThrow(ForbiddenError);
  });
});

describe("deleteClub", () => {
  it("hard-deletes a club with no tournament history", async () => {
    const owner = await signUp({
      email: "del-owner@example.com",
      password: "password123",
      name: "Owner",
    });
    const { club } = await createClub({ userId: owner.id, name: "Club A" });

    const result = await deleteClub({
      clubId: club.id,
      requestedByUserId: owner.id,
    });

    expect(result.hard).toBe(true);
    expect(await prisma.club.findUnique({ where: { id: club.id } })).toBeNull();
  });

  it("soft-deletes a club that has tournament history", async () => {
    const owner = await signUp({
      email: "del-owner2@example.com",
      password: "password123",
      name: "Owner",
    });
    const { club, membership: ownerMembership } = await createClub({
      userId: owner.id,
      name: "Club A",
    });
    await submitSkillLevel({
      membershipId: ownerMembership.id,
      userId: owner.id,
      skillLevel: 3,
    });
    for (let i = 0; i < 3; i++) {
      const m = await signUp({
        email: `del-member${i}@example.com`,
        password: "password123",
        name: `Member ${i}`,
      });
      const membership = await joinClub({
        userId: m.id,
        inviteCode: club.inviteCode,
      });
      await submitSkillLevel({
        membershipId: membership.id,
        userId: m.id,
        skillLevel: 3,
      });
    }
    await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: owner.id,
    });

    const result = await deleteClub({
      clubId: club.id,
      requestedByUserId: owner.id,
    });

    expect(result.hard).toBe(false);
    const stored = await prisma.club.findUnique({ where: { id: club.id } });
    expect(stored).not.toBeNull();
    expect(stored!.deletedAt).not.toBeNull();
  });

  it("rejects deletion when the requester is not an admin", async () => {
    const owner = await signUp({
      email: "del-owner3@example.com",
      password: "password123",
      name: "Owner",
    });
    const { club } = await createClub({ userId: owner.id, name: "Club A" });
    const member = await signUp({
      email: "del-member2@example.com",
      password: "password123",
      name: "Member",
    });
    await joinClub({ userId: member.id, inviteCode: club.inviteCode });

    await expect(
      deleteClub({ clubId: club.id, requestedByUserId: member.id }),
    ).rejects.toThrow(ForbiddenError);
  });

  it("excludes a deleted club from the owner's club list and blocks new joins", async () => {
    const owner = await signUp({
      email: "del-owner4@example.com",
      password: "password123",
      name: "Owner",
    });
    const { club } = await createClub({ userId: owner.id, name: "Club A" });
    await submitSkillLevel({
      membershipId: (await prisma.membership.findFirstOrThrow({
        where: { clubId: club.id, userId: owner.id },
      })).id,
      userId: owner.id,
      skillLevel: 3,
    });
    for (let i = 0; i < 3; i++) {
      const m = await signUp({
        email: `del-member${i}b@example.com`,
        password: "password123",
        name: `Member ${i}`,
      });
      const membership = await joinClub({
        userId: m.id,
        inviteCode: club.inviteCode,
      });
      await submitSkillLevel({
        membershipId: membership.id,
        userId: m.id,
        skillLevel: 3,
      });
    }
    await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: owner.id,
    });
    await deleteClub({ clubId: club.id, requestedByUserId: owner.id });

    const clubs = await listClubsForUser(owner.id);
    expect(clubs.map((c) => c.id)).not.toContain(club.id);

    const newJoiner = await signUp({
      email: "del-newjoiner@example.com",
      password: "password123",
      name: "New Joiner",
    });
    await expect(
      joinClub({ userId: newJoiner.id, inviteCode: club.inviteCode }),
    ).rejects.toThrow(ClubNotFoundError);
  });
});
