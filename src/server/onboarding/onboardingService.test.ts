import { describe, it, expect } from "vitest";
import {
  submitSkillLevel,
  InvalidSkillLevelError,
  ForbiddenError,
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
