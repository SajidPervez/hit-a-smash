import { describe, it, expect } from "vitest";
import {
  listClubsForUser,
  switchActiveClub,
  NotAMemberError,
} from "./membershipService";
import { createClub, joinClub } from "@/server/clubs/clubService";
import { signUp } from "@/server/auth/authService";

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
