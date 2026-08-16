import { describe, it, expect } from "vitest";
import {
  createTournament,
  listTournamentsForClub,
  getTournamentById,
  cancelTournament,
  NotEnoughActiveMembersError,
  ForbiddenError,
  NotAdminError,
  AlreadyFinishedError,
} from "./tournamentService";
import { InvalidTeamSizeError } from "./pairingEngine";
import { prisma } from "@/lib/prisma";

async function createClubWithActiveMembers(skillLevels: number[]) {
  const club = await prisma.club.create({
    data: {
      name: "Test Club",
      inviteCode: `CODE${Math.random()}`,
    },
  });
  const memberships = [];
  for (const [i, skillLevel] of skillLevels.entries()) {
    const user = await prisma.user.create({
      data: {
        email: `member${i}-${Math.random()}@example.com`,
        name: `Member ${i}`,
        passwordHash: "hash",
      },
    });
    const membership = await prisma.membership.create({
      data: {
        userId: user.id,
        clubId: club.id,
        role: i === 0 ? "ADMIN" : "MEMBER",
        status: "ACTIVE",
        skillLevel,
      },
    });
    memberships.push(membership);
  }
  return { club, memberships };
}

describe("createTournament", () => {
  it("rejects creating a tournament when fewer than 4 active members", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      3, 3, 3,
    ]);

    await expect(
      createTournament({
        clubId: club.id,
        format: "SINGLES",
        requestedByUserId: memberships[0].userId,
      }),
    ).rejects.toThrow(NotEnoughActiveMembersError);
  });

  it("rejects when the requester is not an active member of the club", async () => {
    const { club } = await createClubWithActiveMembers([5, 3, 4, 2]);
    const outsider = await prisma.user.create({
      data: {
        email: `outsider-${Math.random()}@example.com`,
        name: "Outsider",
        passwordHash: "hash",
      },
    });

    await expect(
      createTournament({
        clubId: club.id,
        format: "SINGLES",
        requestedByUserId: outsider.id,
      }),
    ).rejects.toThrow(ForbiddenError);
  });

  it("builds a skill-balanced singles bracket (strongest vs weakest)", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const [skill5, skill3, skill4, skill2] = memberships;

    const tournament = await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
    });

    expect(tournament.format).toBe("SINGLES");
    expect(tournament.entrants).toHaveLength(4);
    tournament.entrants.forEach((e) => expect(e.members).toHaveLength(1));

    const entrantIdFor = (membershipId: string) =>
      tournament.entrants.find((e) =>
        e.members.some((m) => m.membershipId === membershipId),
      )!.id;

    expect(tournament.matches).toHaveLength(2);
    const pairs = tournament.matches.map((m) => [m.entrantAId, m.entrantBId].sort());
    expect(pairs).toContainEqual(
      [entrantIdFor(skill5.id), entrantIdFor(skill2.id)].sort(),
    );
    expect(pairs).toContainEqual(
      [entrantIdFor(skill4.id), entrantIdFor(skill3.id)].sort(),
    );
  });

  it("builds skill-balanced doubles teams (highest paired with lowest)", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      8, 7, 6, 5,
    ]);
    const [skill8, skill7, skill6, skill5] = memberships;

    const tournament = await createTournament({
      clubId: club.id,
      format: "DOUBLES",
      requestedByUserId: memberships[0].userId,
    });

    expect(tournament.entrants).toHaveLength(2);
    tournament.entrants.forEach((e) => expect(e.members).toHaveLength(2));

    const memberIdsOf = (entrant: (typeof tournament.entrants)[number]) =>
      entrant.members.map((m) => m.membershipId).sort();

    const teams = tournament.entrants.map(memberIdsOf);
    expect(teams).toContainEqual([skill8.id, skill5.id].sort());
    expect(teams).toContainEqual([skill7.id, skill6.id].sort());
    tournament.entrants.forEach((e) => expect(e.avgSkill).toBe(6.5));

    expect(tournament.matches).toHaveLength(1);
  });

  it("builds skill-balanced teams of a configurable size (>2 players/team)", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      9, 8, 7, 3, 2, 1,
    ]);
    const [m9, m8, m7, m3, m2, m1] = memberships;

    const tournament = await createTournament({
      clubId: club.id,
      format: "TEAM",
      teamSize: 3,
      requestedByUserId: memberships[0].userId,
    });

    expect(tournament.teamSize).toBe(3);
    expect(tournament.entrants).toHaveLength(2);
    tournament.entrants.forEach((e) => expect(e.members).toHaveLength(3));

    const memberIdsOf = (entrant: (typeof tournament.entrants)[number]) =>
      entrant.members.map((m) => m.membershipId).sort();

    const teams = tournament.entrants.map(memberIdsOf);
    expect(teams).toContainEqual([m9.id, m3.id, m2.id].sort());
    expect(teams).toContainEqual([m8.id, m7.id, m1.id].sort());

    const avgSkills = tournament.entrants.map((e) => e.avgSkill).sort();
    expect(avgSkills[0]).toBeCloseTo(14 / 3);
    expect(avgSkills[1]).toBeCloseTo(16 / 3);

    expect(tournament.matches).toHaveLength(1);
  });

  it("rejects a TEAM tournament when member count doesn't divide evenly by teamSize", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);

    await expect(
      createTournament({
        clubId: club.id,
        format: "TEAM",
        teamSize: 3,
        requestedByUserId: memberships[0].userId,
      }),
    ).rejects.toThrow(InvalidTeamSizeError);
  });

  it("auto-decides a bye match at creation when the entrant count is odd", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 4, 3, 2, 1,
    ]);

    const tournament = await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
    });

    expect(tournament.entrants).toHaveLength(5);
    expect(tournament.matches).toHaveLength(3);
    const byeMatches = tournament.matches.filter((m) => m.entrantBId === null);
    expect(byeMatches).toHaveLength(1);
    expect(byeMatches[0].winnerId).toBe(byeMatches[0].entrantAId);

    const realMatches = tournament.matches.filter((m) => m.entrantBId !== null);
    expect(realMatches).toHaveLength(2);
    realMatches.forEach((m) => expect(m.winnerId).toBeNull());

    expect(tournament.status).toBe("ACTIVE");
  });
});

describe("listTournamentsForClub", () => {
  it("lists tournaments created for a club, most recent first", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const requestedByUserId = memberships[0].userId;

    await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId,
    });
    const second = await createTournament({
      clubId: club.id,
      format: "DOUBLES",
      requestedByUserId,
    });

    const tournaments = await listTournamentsForClub(club.id);

    expect(tournaments).toHaveLength(2);
    expect(tournaments[0].id).toBe(second.id);
  });
});

describe("getTournamentById", () => {
  it("returns the tournament with entrant member names and matches", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);

    const created = await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
    });

    const tournament = await getTournamentById(created.id);

    expect(tournament).toMatchObject({ id: created.id, format: "SINGLES" });
    expect(tournament!.entrants).toHaveLength(4);
    tournament!.entrants.forEach((e) => {
      expect(e.members[0].name).toBeTruthy();
    });
    expect(tournament!.matches).toHaveLength(2);
  });

  it("returns null for an unknown tournament id", async () => {
    expect(await getTournamentById("nope")).toBeNull();
  });
});

describe("cancelTournament", () => {
  it("cancels an active tournament when requested by an admin", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const tournament = await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
    });

    const cancelled = await cancelTournament({
      tournamentId: tournament.id,
      requestedByUserId: memberships[0].userId,
    });

    expect(cancelled.status).toBe("CANCELLED");
  });

  it("rejects cancellation when the requester is not an admin", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const tournament = await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
    });

    await expect(
      cancelTournament({
        tournamentId: tournament.id,
        requestedByUserId: memberships[1].userId,
      }),
    ).rejects.toThrow(NotAdminError);
  });

  it("rejects cancelling a tournament that's already finished", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const tournament = await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
    });
    await cancelTournament({
      tournamentId: tournament.id,
      requestedByUserId: memberships[0].userId,
    });

    await expect(
      cancelTournament({
        tournamentId: tournament.id,
        requestedByUserId: memberships[0].userId,
      }),
    ).rejects.toThrow(AlreadyFinishedError);
  });
});
