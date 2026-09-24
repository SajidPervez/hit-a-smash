import { describe, it, expect } from "vitest";
import {
  submitSkillLevel,
  updateSkillLevel,
  completeOnboardingTour,
  dismissSetupChecklist,
  InvalidSkillLevelError,
  ForbiddenError,
  NotActiveMemberError,
} from "./onboardingService";
import { createClub, joinClub } from "@/server/clubs/clubService";
import { signUp } from "@/server/auth/authService";

async function setupPendingMembership() {
  const owner = await signUp({
    email: "owner@example.com",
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
  return { membership, joiner };
}

describe("submitSkillLevel", () => {
  it("activates a pending membership once a valid skill level is submitted", async () => {
    const { membership, joiner } = await setupPendingMembership();

    const updated = await submitSkillLevel({
      membershipId: membership.id,
      userId: joiner.id,
      skillLevel: 3,
    });

    expect(updated.status).toBe("ACTIVE");
    expect(updated.skillLevel).toBe(3);
  });

  it("rejects a skill level outside the 1-5 range", async () => {
    const { membership, joiner } = await setupPendingMembership();

    await expect(
      submitSkillLevel({
        membershipId: membership.id,
        userId: joiner.id,
        skillLevel: 9,
      }),
    ).rejects.toThrow(InvalidSkillLevelError);
  });

  it("rejects submitting a skill level for someone else's membership", async () => {
    const { membership } = await setupPendingMembership();
    const outsider = await signUp({
      email: "outsider@example.com",
      password: "password123",
      name: "Outsider",
    });

    await expect(
      submitSkillLevel({
        membershipId: membership.id,
        userId: outsider.id,
        skillLevel: 3,
      }),
    ).rejects.toThrow(ForbiddenError);
  });
});

describe("updateSkillLevel", () => {
  async function setupActiveMembership() {
    const owner = await signUp({
      email: "owner2@example.com",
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

    const joiner = await signUp({
      email: "joiner2@example.com",
      password: "password123",
      name: "Joiner",
    });
    const membership = await joinClub({
      userId: joiner.id,
      inviteCode: club.inviteCode,
    });
    await submitSkillLevel({
      membershipId: membership.id,
      userId: joiner.id,
      skillLevel: 2,
    });
    return { club, owner, joiner, membership };
  }

  it("lets the member update their own skill level", async () => {
    const { joiner, membership } = await setupActiveMembership();

    const updated = await updateSkillLevel({
      membershipId: membership.id,
      requestedByUserId: joiner.id,
      skillLevel: 4,
    });

    expect(updated.skillLevel).toBe(4);
  });

  it("lets a club admin update another member's skill level", async () => {
    const { owner, membership } = await setupActiveMembership();

    const updated = await updateSkillLevel({
      membershipId: membership.id,
      requestedByUserId: owner.id,
      skillLevel: 5,
    });

    expect(updated.skillLevel).toBe(5);
  });

  it("rejects an update from someone who is neither the member nor an admin", async () => {
    const { membership } = await setupActiveMembership();
    const outsider = await signUp({
      email: "outsider2@example.com",
      password: "password123",
      name: "Outsider",
    });

    await expect(
      updateSkillLevel({
        membershipId: membership.id,
        requestedByUserId: outsider.id,
        skillLevel: 4,
      }),
    ).rejects.toThrow(ForbiddenError);
  });

  it("rejects updating a membership that hasn't finished onboarding yet", async () => {
    const { membership } = await setupPendingMembership();

    await expect(
      updateSkillLevel({
        membershipId: membership.id,
        requestedByUserId: membership.userId,
        skillLevel: 4,
      }),
    ).rejects.toThrow(NotActiveMemberError);
  });

  it("rejects a skill level outside the 1-5 range", async () => {
    const { joiner, membership } = await setupActiveMembership();

    await expect(
      updateSkillLevel({
        membershipId: membership.id,
        requestedByUserId: joiner.id,
        skillLevel: 0,
      }),
    ).rejects.toThrow(InvalidSkillLevelError);
  });
});

describe("completeOnboardingTour", () => {
  it("sets tourCompletedAt once and is idempotent", async () => {
    const user = await signUp({
      email: "tour-user@example.com",
      password: "password123",
      name: "Tour User",
    });

    const first = await completeOnboardingTour({ userId: user.id });
    expect(first.tourCompletedAt).not.toBeNull();

    const second = await completeOnboardingTour({ userId: user.id });
    expect(second.tourCompletedAt).toEqual(first.tourCompletedAt);
  });

  it("rejects an unknown user", async () => {
    await expect(
      completeOnboardingTour({ userId: "no-such-user" }),
    ).rejects.toThrow(ForbiddenError);
  });
});

describe("dismissSetupChecklist", () => {
  it("sets setupChecklistDismissedAt on the member's own membership and is idempotent", async () => {
    const owner = await signUp({
      email: "checklist-owner@example.com",
      password: "password123",
      name: "Checklist Owner",
    });
    const { membership } = await createClub({
      userId: owner.id,
      name: "Checklist Club",
    });

    const first = await dismissSetupChecklist({
      membershipId: membership.id,
      userId: owner.id,
    });
    expect(first.setupChecklistDismissedAt).not.toBeNull();

    const second = await dismissSetupChecklist({
      membershipId: membership.id,
      userId: owner.id,
    });
    expect(second.setupChecklistDismissedAt).toEqual(
      first.setupChecklistDismissedAt,
    );
  });

  it("rejects dismissing someone else's membership", async () => {
    const owner = await signUp({
      email: "checklist-owner2@example.com",
      password: "password123",
      name: "Checklist Owner",
    });
    const { membership } = await createClub({
      userId: owner.id,
      name: "Checklist Club 2",
    });
    const outsider = await signUp({
      email: "checklist-outsider@example.com",
      password: "password123",
      name: "Outsider",
    });

    await expect(
      dismissSetupChecklist({
        membershipId: membership.id,
        userId: outsider.id,
      }),
    ).rejects.toThrow(ForbiddenError);
  });
});
