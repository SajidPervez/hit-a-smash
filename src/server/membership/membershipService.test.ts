import { describe, it, expect } from "vitest";
import {
  listClubsForUser,
  switchActiveClub,
  ensureActiveClub,
  promoteToAdmin,
  removeMember,
  leaveClub,
  NotAMemberError,
  ForbiddenError,
  NotActiveMemberError,
  CannotRemoveAdminError,
} from "./membershipService";
import { createClub, joinClub } from "@/server/clubs/clubService";
import { signUp } from "@/server/auth/authService";
import { submitSkillLevel } from "@/server/onboarding/onboardingService";
import { prisma } from "@/lib/prisma";

describe("listClubsForUser", () => {
  it("lists every club a user belongs to", async () => {
    const user = await signUp({
      email: "multi@example.com",
      password: "password123",
      name: "Multi",
    });
    const { club: clubA } = await createClub({ userId: user.id, name: "A" });

    const owner2 = await signUp({
      email: "owner2@example.com",
      password: "password123",
      name: "Owner2",
    });
    const { club: clubB } = await createClub({
      userId: owner2.id,
      name: "B",
    });
    await joinClub({ userId: user.id, inviteCode: clubB.inviteCode });

    const clubs = await listClubsForUser(user.id);

    expect(clubs.map((c) => c.id).sort()).toEqual(
      [clubA.id, clubB.id].sort(),
    );
    const membershipA = clubs.find((c) => c.id === clubA.id)!;
    expect(membershipA).toMatchObject({ role: "ADMIN", status: "PENDING" });
    const membershipB = clubs.find((c) => c.id === clubB.id)!;
    expect(membershipB).toMatchObject({ role: "MEMBER", status: "PENDING" });
  });
});

describe("switchActiveClub", () => {
  it("sets the user's active club when they are a member", async () => {
    const user = await signUp({
      email: "switcher@example.com",
      password: "password123",
      name: "Switcher",
    });
    const { club } = await createClub({ userId: user.id, name: "A" });

    const updated = await switchActiveClub({
      userId: user.id,
      clubId: club.id,
    });

    expect(updated.activeClubId).toBe(club.id);
  });

  it("rejects switching to a club the user does not belong to", async () => {
    const user = await signUp({
      email: "outsider@example.com",
      password: "password123",
      name: "Outsider",
    });
    const owner = await signUp({
      email: "owner3@example.com",
      password: "password123",
      name: "Owner3",
    });
    const { club } = await createClub({ userId: owner.id, name: "A" });

    await expect(
      switchActiveClub({ userId: user.id, clubId: club.id }),
    ).rejects.toThrow(NotAMemberError);
  });
});

describe("ensureActiveClub", () => {
  it("sets the active club even when the user's activeClubId is null", async () => {
    // SQL `<>` excludes NULL rows — a user whose active club was never set
    // used to stay stuck on the first-club fallback forever.
    const user = await signUp({
      email: "nullactive@example.com",
      password: "password123",
      name: "Null Active",
    });
    const owner = await signUp({
      email: "nullactive-owner@example.com",
      password: "password123",
      name: "Null Active Owner",
    });
    const { club } = await createClub({ userId: owner.id, name: "A" });
    const { joinClub } = await import("@/server/clubs/clubService");
    await joinClub({ userId: user.id, inviteCode: club.inviteCode });
    // Simulate a legacy user row with no active club selected.
    await prisma.user.update({
      where: { id: user.id },
      data: { activeClubId: null },
    });

    await ensureActiveClub(user.id, club.id);

    const refreshed = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { activeClubId: true },
    });
    expect(refreshed.activeClubId).toBe(club.id);
  });

  it("leaves the active club untouched when it is already current", async () => {
    const user = await signUp({
      email: "sameactive@example.com",
      password: "password123",
      name: "Same Active",
    });
    const { club } = await createClub({ userId: user.id, name: "A" });

    await ensureActiveClub(user.id, club.id);
    const refreshed = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { activeClubId: true },
    });
    expect(refreshed.activeClubId).toBe(club.id);
  });
});

describe("promoteToAdmin", () => {
  async function setupClubWithActiveMember() {
    const admin = await signUp({
      email: "admin@example.com",
      password: "password123",
      name: "Admin",
    });
    const { club, membership: adminMembership } = await createClub({
      userId: admin.id,
      name: "Club A",
    });
    await submitSkillLevel({
      membershipId: adminMembership.id,
      userId: admin.id,
      skillLevel: 3,
    });

    const member = await signUp({
      email: "member@example.com",
      password: "password123",
      name: "Member",
    });
    const membership = await joinClub({
      userId: member.id,
      inviteCode: club.inviteCode,
    });
    return { club, admin, member, membership };
  }

  it("promotes an active member to admin when requested by a current admin", async () => {
    const { club, admin, member, membership } =
      await setupClubWithActiveMember();
    await submitSkillLevel({
      membershipId: membership.id,
      userId: member.id,
      skillLevel: 3,
    });

    const promoted = await promoteToAdmin({
      clubId: club.id,
      membershipId: membership.id,
      requestedByUserId: admin.id,
    });

    expect(promoted.role).toBe("ADMIN");
  });

  it("rejects promotion when the requester is not an admin", async () => {
    const { club, member, membership } = await setupClubWithActiveMember();
    await submitSkillLevel({
      membershipId: membership.id,
      userId: member.id,
      skillLevel: 3,
    });

    await expect(
      promoteToAdmin({
        clubId: club.id,
        membershipId: membership.id,
        requestedByUserId: member.id,
      }),
    ).rejects.toThrow(ForbiddenError);
  });

  it("rejects promoting a member who hasn't finished onboarding", async () => {
    const { club, admin, membership } = await setupClubWithActiveMember();

    await expect(
      promoteToAdmin({
        clubId: club.id,
        membershipId: membership.id,
        requestedByUserId: admin.id,
      }),
    ).rejects.toThrow(NotActiveMemberError);
  });
});

describe("removeMember", () => {
  async function setupClubWithAdminAndMember() {
    const admin = await signUp({
      email: "admin2@example.com",
      password: "password123",
      name: "Admin",
    });
    const { club, membership: adminMembership } = await createClub({
      userId: admin.id,
      name: "Club A",
    });
    await submitSkillLevel({
      membershipId: adminMembership.id,
      userId: admin.id,
      skillLevel: 3,
    });

    const member = await signUp({
      email: "member2@example.com",
      password: "password123",
      name: "Member",
    });
    const membership = await joinClub({
      userId: member.id,
      inviteCode: club.inviteCode,
    });
    return { club, admin, adminMembership, member, membership };
  }

  it("soft-removes a non-admin member when requested by an admin", async () => {
    const { club, admin, membership } = await setupClubWithAdminAndMember();

    const removed = await removeMember({
      clubId: club.id,
      membershipId: membership.id,
      requestedByUserId: admin.id,
    });

    expect(removed.status).toBe("REMOVED");
  });

  it("rejects removal when the requester is not an admin", async () => {
    const { club, member, membership } = await setupClubWithAdminAndMember();

    await expect(
      removeMember({
        clubId: club.id,
        membershipId: membership.id,
        requestedByUserId: member.id,
      }),
    ).rejects.toThrow(ForbiddenError);
  });

  it("rejects removing an admin", async () => {
    const { club, admin, adminMembership } =
      await setupClubWithAdminAndMember();

    await expect(
      removeMember({
        clubId: club.id,
        membershipId: adminMembership.id,
        requestedByUserId: admin.id,
      }),
    ).rejects.toThrow(CannotRemoveAdminError);
  });
});

describe("leaveClub", () => {
  it("lets a non-admin member leave voluntarily", async () => {
    const owner = await signUp({
      email: "owner4@example.com",
      password: "password123",
      name: "Owner",
    });
    const { club } = await createClub({ userId: owner.id, name: "Club A" });
    const member = await signUp({
      email: "member3@example.com",
      password: "password123",
      name: "Member",
    });
    await joinClub({ userId: member.id, inviteCode: club.inviteCode });

    const left = await leaveClub({ userId: member.id, clubId: club.id });

    expect(left.status).toBe("REMOVED");
  });

  it("rejects an admin trying to leave", async () => {
    const owner = await signUp({
      email: "owner5@example.com",
      password: "password123",
      name: "Owner",
    });
    const { club } = await createClub({ userId: owner.id, name: "Club A" });

    await expect(
      leaveClub({ userId: owner.id, clubId: club.id }),
    ).rejects.toThrow(CannotRemoveAdminError);
  });
});

describe("removed memberships are excluded from active use", () => {
  it("listClubsForUser no longer lists a club the user was removed from", async () => {
    const owner = await signUp({
      email: "owner6@example.com",
      password: "password123",
      name: "Owner",
    });
    const { club } = await createClub({ userId: owner.id, name: "Club A" });
    const member = await signUp({
      email: "member4@example.com",
      password: "password123",
      name: "Member",
    });
    await joinClub({ userId: member.id, inviteCode: club.inviteCode });
    await leaveClub({ userId: member.id, clubId: club.id });

    const clubs = await listClubsForUser(member.id);

    expect(clubs.map((c) => c.id)).not.toContain(club.id);
  });

  it("switchActiveClub rejects a club the user was removed from", async () => {
    const owner = await signUp({
      email: "owner7@example.com",
      password: "password123",
      name: "Owner",
    });
    const { club } = await createClub({ userId: owner.id, name: "Club A" });
    const member = await signUp({
      email: "member5@example.com",
      password: "password123",
      name: "Member",
    });
    await joinClub({ userId: member.id, inviteCode: club.inviteCode });
    await leaveClub({ userId: member.id, clubId: club.id });

    await expect(
      switchActiveClub({ userId: member.id, clubId: club.id }),
    ).rejects.toThrow(NotAMemberError);
  });
});
