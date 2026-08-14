import { describe, it, expect } from "vitest";
import {
  createClub,
  joinClub,
  getClubDetail,
  ClubNotFoundError,
} from "./clubService";
import { signUp } from "@/server/auth/authService";
import { submitSkillLevel } from "@/server/onboarding/onboardingService";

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
    expect(club.inviteCode).toBeTruthy();
    expect(membership.role).toBe("ADMIN");
    expect(membership.userId).toBe(owner.id);
    expect(membership.clubId).toBe(club.id);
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
