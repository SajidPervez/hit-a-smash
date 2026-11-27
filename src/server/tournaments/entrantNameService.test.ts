import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { signUp } from "@/server/auth/authService";
import { createAndFinalizeTournament } from "./testHelpers";
import {
  InvalidTeamNameError,
  NotYourTeamError,
  TeamNameTakenError,
  TournamentFinishedError,
  EntrantNotFoundError,
  normalizeTeamName,
  setEntrantName,
} from "./entrantNameService";

describe("normalizeTeamName", () => {
  it("trims and collapses whitespace", () => {
    expect(normalizeTeamName("  Net   Ninjas \n")).toBe("Net Ninjas");
  });

  it("treats empty or null as no name", () => {
    expect(normalizeTeamName(null)).toBeNull();
    expect(normalizeTeamName("   ")).toBeNull();
  });

  it("allows letters, digits, punctuation and emoji", () => {
    expect(normalizeTeamName("Smash Bros. #1 🏸")).toBe("Smash Bros. #1 🏸");
  });

  it("rejects names over 30 characters", () => {
    expect(() => normalizeTeamName("x".repeat(31))).toThrow(InvalidTeamNameError);
    expect(normalizeTeamName("x".repeat(30))).toBe("x".repeat(30));
  });

  it("rejects control and invisible formatting characters", () => {
    expect(() => normalizeTeamName("Bad\u0007Name")).toThrow(InvalidTeamNameError);
    // Right-to-left override, which could reorder text on screen.
    // Built from code points so the source itself holds no invisible characters.
    const rightToLeftOverride = String.fromCodePoint(0x202e);
    const zeroWidthSpace = String.fromCodePoint(0x200b);
    expect(() => normalizeTeamName(`abc${rightToLeftOverride}def`)).toThrow(InvalidTeamNameError);
    expect(() => normalizeTeamName(`zero${zeroWidthSpace}width`)).toThrow(InvalidTeamNameError);
  });
});

/** A club with an admin and 3 players, and a finalized singles tournament. */
async function setup() {
  const club = await prisma.club.create({
    data: { name: "Names Club", inviteCode: `CODE${Math.random()}` },
  });
  const users = [];
  const memberships = [];
  for (let i = 0; i < 4; i++) {
    const user = await signUp({
      email: `n${i}-${Math.random()}@example.com`,
      password: "password123",
      name: `Player ${i}`,
    });
    users.push(user);
    memberships.push(
      await prisma.membership.create({
        data: {
          userId: user.id,
          clubId: club.id,
          role: i === 0 ? "ADMIN" : "MEMBER",
          status: "ACTIVE",
          skillLevel: 3,
          selfSkillLevel: 3,
        },
      }),
    );
  }
  const tournament = await createAndFinalizeTournament({
    clubId: club.id,
    requestedByUserId: users[0].id,
    format: "SINGLES",
    memberIds: memberships.map((m) => m.id),
  });
  // Singles: one entrant per player. Find each player's entrant.
  const entrantOf = (membershipId: string) =>
    tournament.entrants.find((e) => e.members.some((m) => m.membershipId === membershipId))!;
  return { club, users, memberships, tournament, entrantOf };
}

describe("setEntrantName", () => {
  it("lets a team's own member name it", async () => {
    const { users, memberships, entrantOf } = await setup();
    const entrant = entrantOf(memberships[1].id);

    const updated = await setEntrantName({
      entrantId: entrant.id,
      requestedByUserId: users[1].id,
      name: "  Net Ninjas ",
    });

    expect(updated.name).toBe("Net Ninjas");
  });

  it("lets a club admin name any team", async () => {
    const { users, memberships, entrantOf } = await setup();
    const entrant = entrantOf(memberships[2].id);

    const updated = await setEntrantName({
      entrantId: entrant.id,
      requestedByUserId: users[0].id,
      name: "Admin's pick",
    });

    expect(updated.name).toBe("Admin's pick");
  });

  it("refuses a member of a different team", async () => {
    const { users, memberships, entrantOf } = await setup();
    const entrant = entrantOf(memberships[2].id);

    await expect(
      setEntrantName({ entrantId: entrant.id, requestedByUserId: users[1].id, name: "Mine now" }),
    ).rejects.toBeInstanceOf(NotYourTeamError);
    expect((await prisma.entrant.findUniqueOrThrow({ where: { id: entrant.id } })).name).toBeNull();
  });

  it("refuses someone who is not in the club at all", async () => {
    const { memberships, entrantOf } = await setup();
    const outsider = await signUp({
      email: `out-${Math.random()}@example.com`,
      password: "password123",
      name: "Outsider",
    });

    await expect(
      setEntrantName({
        entrantId: entrantOf(memberships[1].id).id,
        requestedByUserId: outsider.id,
        name: "Hijack",
      }),
    ).rejects.toBeInstanceOf(NotYourTeamError);
  });

  it("refuses a team member who has been removed from the club", async () => {
    const { users, memberships, entrantOf } = await setup();
    await prisma.membership.update({
      where: { id: memberships[1].id },
      data: { status: "REMOVED" },
    });

    await expect(
      setEntrantName({
        entrantId: entrantOf(memberships[1].id).id,
        requestedByUserId: users[1].id,
        name: "Ghost",
      }),
    ).rejects.toBeInstanceOf(NotYourTeamError);
  });

  it("keeps names unique within a tournament, ignoring case", async () => {
    const { users, memberships, entrantOf } = await setup();
    await setEntrantName({
      entrantId: entrantOf(memberships[1].id).id,
      requestedByUserId: users[1].id,
      name: "Net Ninjas",
    });

    await expect(
      setEntrantName({
        entrantId: entrantOf(memberships[2].id).id,
        requestedByUserId: users[2].id,
        name: "net NINJAS",
      }),
    ).rejects.toBeInstanceOf(TeamNameTakenError);
  });

  it("lets a team keep or re-save its own name", async () => {
    const { users, memberships, entrantOf } = await setup();
    const entrantId = entrantOf(memberships[1].id).id;
    await setEntrantName({ entrantId, requestedByUserId: users[1].id, name: "Net Ninjas" });

    const again = await setEntrantName({ entrantId, requestedByUserId: users[1].id, name: "NET NINJAS" });

    expect(again.name).toBe("NET NINJAS");
  });

  it("clears the name with null or an empty string", async () => {
    const { users, memberships, entrantOf } = await setup();
    const entrantId = entrantOf(memberships[1].id).id;
    await setEntrantName({ entrantId, requestedByUserId: users[1].id, name: "Net Ninjas" });

    expect((await setEntrantName({ entrantId, requestedByUserId: users[1].id, name: null })).name).toBeNull();
    await setEntrantName({ entrantId, requestedByUserId: users[1].id, name: "Again" });
    expect((await setEntrantName({ entrantId, requestedByUserId: users[1].id, name: "  " })).name).toBeNull();
  });

  it("frees a name for another team once it is cleared", async () => {
    const { users, memberships, entrantOf } = await setup();
    const a = entrantOf(memberships[1].id).id;
    const b = entrantOf(memberships[2].id).id;
    await setEntrantName({ entrantId: a, requestedByUserId: users[1].id, name: "Net Ninjas" });
    await setEntrantName({ entrantId: a, requestedByUserId: users[1].id, name: null });

    const taken = await setEntrantName({ entrantId: b, requestedByUserId: users[2].id, name: "Net Ninjas" });

    expect(taken.name).toBe("Net Ninjas");
  });

  it("allows the same name in a different tournament", async () => {
    const first = await setup();
    const second = await setup();
    await setEntrantName({
      entrantId: first.entrantOf(first.memberships[1].id).id,
      requestedByUserId: first.users[1].id,
      name: "Net Ninjas",
    });

    const other = await setEntrantName({
      entrantId: second.entrantOf(second.memberships[1].id).id,
      requestedByUserId: second.users[1].id,
      name: "Net Ninjas",
    });

    expect(other.name).toBe("Net Ninjas");
  });

  it("can't be changed once the tournament is finished or cancelled", async () => {
    const { users, memberships, tournament, entrantOf } = await setup();
    const entrantId = entrantOf(memberships[1].id).id;

    for (const status of ["COMPLETED", "CANCELLED"] as const) {
      await prisma.tournament.update({ where: { id: tournament.id }, data: { status } });
      await expect(
        setEntrantName({ entrantId, requestedByUserId: users[1].id, name: "Late" }),
      ).rejects.toBeInstanceOf(TournamentFinishedError);
    }
  });

  it("404s an unknown team", async () => {
    const { users } = await setup();
    await expect(
      setEntrantName({ entrantId: "nope", requestedByUserId: users[0].id, name: "X" }),
    ).rejects.toBeInstanceOf(EntrantNotFoundError);
  });
});
