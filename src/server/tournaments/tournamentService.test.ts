import { describe, it, expect } from "vitest";
import {
  createTournament,
  finalizeTournament,
  previewFinalizePairing,
  listTournamentsForClub,
  getTournamentById,
  cancelTournament,
  pauseTournament,
  getDefaultTournamentTitle,
  NotEnoughActiveMembersError,
  NotEnoughEnrolledError,
  NotEnrollingError,
  ForbiddenError,
  NotAdminError,
  AlreadyFinishedError,
  TournamentNotPausableError,
  InvalidKnockoutCutoffError,
} from "./tournamentService";
import { InvalidTeamSizeError, InvalidGroupingError } from "./pairingEngine";
import { createAndFinalizeTournament } from "./testHelpers";
import { prisma } from "@/lib/prisma";
describe("getDefaultTournamentTitle", () => {
  it("includes the creation month and year", () => {
    expect(getDefaultTournamentTitle(new Date("2026-03-15T12:00:00Z"))).toBe(
      "March 2026 Tournament",
    );
  });
});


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

  it("rejects when the requester isn't a member of the club at all", async () => {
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

  it("rejects when the requester is an active member but not an admin", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);

    await expect(
      createTournament({
        clubId: club.id,
        format: "SINGLES",
        requestedByUserId: memberships[1].userId,
      }),
    ).rejects.toThrow(ForbiddenError);
  });

  it("creates an ENROLLING shell with no entrants or matches yet", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);

    const tournament = await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
    });

    expect(tournament.status).toBe("ENROLLING");
    expect(await prisma.entrant.count({ where: { tournamentId: tournament.id } })).toBe(0);
    expect(await prisma.match.count({ where: { tournamentId: tournament.id } })).toBe(0);
  });

  it("creates a GROUP_KNOCKOUT shell with a valid power-of-2 knockoutCutoff", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);

    const tournament = await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
      structure: "GROUP_KNOCKOUT",
      knockoutCutoff: 4,
    });

    expect(tournament.structure).toBe("GROUP_KNOCKOUT");
    expect(tournament.knockoutCutoff).toBe(4);
  });

  it("rejects a cutoff that the active format roster cannot produce", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 4, 3, 2, 1, 1,
    ]);

    await expect(
      createTournament({
        clubId: club.id,
        format: "DOUBLES",
        requestedByUserId: memberships[0].userId,
        structure: "GROUP_KNOCKOUT",
        knockoutCutoff: 4,
      }),
    ).rejects.toThrow(/requires at least 8 active members/i);
  });

  it("rejects a GROUP_KNOCKOUT tournament with a non-power-of-2 knockoutCutoff", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);

    await expect(
      createTournament({
        clubId: club.id,
        format: "SINGLES",
        requestedByUserId: memberships[0].userId,
        structure: "GROUP_KNOCKOUT",
        knockoutCutoff: 6,
      }),
    ).rejects.toThrow(InvalidKnockoutCutoffError);
  });

  it("rejects a GROUP_KNOCKOUT tournament missing a knockoutCutoff", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);

    await expect(
      createTournament({
        clubId: club.id,
        format: "SINGLES",
        requestedByUserId: memberships[0].userId,
        structure: "GROUP_KNOCKOUT",
      }),
    ).rejects.toThrow(InvalidKnockoutCutoffError);
  });

  it("rejects a knockoutCutoff on a SINGLE_ELIMINATION tournament", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);

    await expect(
      createTournament({
        clubId: club.id,
        format: "SINGLES",
        requestedByUserId: memberships[0].userId,
        structure: "SINGLE_ELIMINATION",
        knockoutCutoff: 4,
      }),
    ).rejects.toThrow(InvalidKnockoutCutoffError);
  });
});

describe("finalizeTournament (GROUP_KNOCKOUT)", () => {
  it("generates a full round-robin schedule for an even entrant count", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 4, 3, 2,
    ]);

    const tournament = await createAndFinalizeTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
      memberIds: memberships.map((m) => m.id),
      structure: "GROUP_KNOCKOUT",
      knockoutCutoff: 4,
    });

    expect(tournament.status).toBe("ACTIVE");
    expect(tournament.entrants).toHaveLength(4);
    // 4 entrants -> 3 rounds x 2 matches = 6 total (n(n-1)/2), matching
    // roundRobinSchedule.test.ts's already-proven shape.
    expect(tournament.matches).toHaveLength(6);
    const rounds = new Set(tournament.matches.map((m) => m.round));
    expect(rounds.size).toBe(3);
    // No byes: group-stage matches never get an auto-decided entrantBId null.
    tournament.matches.forEach((m) => {
      expect(m.entrantBId).not.toBeNull();
      expect(m.winnerId).toBeNull();
    });
    // 6 sequential real-network match inserts inside finalize's own
    // transaction — occasionally tips past the 30s default under this
    // session's variable Neon latency.
  }, 60000);

  it("generates a round-robin schedule with Rest rounds for an odd entrant count, creating no Match for them", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 4, 3, 2, 1,
    ]);

    const tournament = await createAndFinalizeTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
      memberIds: memberships.map((m) => m.id),
      structure: "GROUP_KNOCKOUT",
      knockoutCutoff: 4,
    });

    expect(tournament.entrants).toHaveLength(5);
    // 5 entrants -> 5 rounds x 2 real matches/round = 10 total.
    expect(tournament.matches).toHaveLength(10);
    // 10 sequential real-network match inserts inside finalize's own
    // transaction — needs more headroom than the default 30s timeout.
  }, 60000);

  it("rejects finalizing when knockoutCutoff exceeds the resulting entrant count", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 4, 3, 2,
    ]);

    await expect(
      createAndFinalizeTournament({
        clubId: club.id,
        format: "SINGLES",
        requestedByUserId: memberships[0].userId,
        memberIds: memberships.map((m) => m.id),
        structure: "GROUP_KNOCKOUT",
        knockoutCutoff: 8,
      }),
    ).rejects.toThrow(/knockout cutoff/i);
  });
});

describe("finalizeTournament", () => {
  it("builds a skill-balanced singles bracket (strongest vs weakest)", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const [skill5, skill3, skill4, skill2] = memberships;

    const tournament = await createAndFinalizeTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
      memberIds: memberships.map((m) => m.id),
    });

    expect(tournament.status).toBe("ACTIVE");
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

    const tournament = await createAndFinalizeTournament({
      clubId: club.id,
      format: "DOUBLES",
      requestedByUserId: memberships[0].userId,
      memberIds: memberships.map((m) => m.id),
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

    const tournament = await createAndFinalizeTournament({
      clubId: club.id,
      format: "TEAM",
      teamSize: 3,
      requestedByUserId: memberships[0].userId,
      memberIds: memberships.map((m) => m.id),
    });

    expect(tournament.teamSize).toBe(3);
    expect(tournament.entrants).toHaveLength(2);
    tournament.entrants.forEach((e) => expect(e.members).toHaveLength(3));

    const memberIdsOf = (entrant: (typeof tournament.entrants)[number]) =>
      entrant.members.map((m) => m.membershipId).sort();

    // The exact split comes from the balanced-pairing cost function (see
    // balancedPairing.test.ts); here we only check the properties that must
    // hold for any valid balanced split.
    const teams = tournament.entrants.map(memberIdsOf);
    expect(teams.flat().sort()).toEqual(memberships.map((m) => m.id).sort());
    const strongestThree = [m9.id, m8.id, m7.id].sort();
    expect(teams).not.toContainEqual(strongestThree);
    expect(teams).not.toContainEqual([m3.id, m2.id, m1.id].sort());

    const skillById = new Map(
      memberships.map((m, i) => [m.id, [9, 8, 7, 3, 2, 1][i]]),
    );
    tournament.entrants.forEach((e) => {
      const mean =
        e.members.reduce((total, m) => total + skillById.get(m.membershipId)!, 0) / 3;
      expect(e.avgSkill).toBeCloseTo(mean);
    });

    expect(tournament.matches).toHaveLength(1);
  });

  it("rejects a TEAM tournament when enrolled count doesn't divide evenly by teamSize", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);

    await expect(
      createAndFinalizeTournament({
        clubId: club.id,
        format: "TEAM",
        teamSize: 3,
        requestedByUserId: memberships[0].userId,
        memberIds: memberships.map((m) => m.id),
      }),
    ).rejects.toThrow(InvalidTeamSizeError);
  });

  it("auto-decides a bye match at finalize when the entrant count is odd", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 4, 3, 2, 1,
    ]);

    const tournament = await createAndFinalizeTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
      memberIds: memberships.map((m) => m.id),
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

  it("honors an admin-submitted custom grouping instead of the auto snake draft", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      8, 7, 6, 5,
    ]);
    const [m8, m7, m6, m5] = memberships;

    const tournament = await createAndFinalizeTournament({
      clubId: club.id,
      format: "DOUBLES",
      requestedByUserId: memberships[0].userId,
      memberIds: memberships.map((m) => m.id),
      // Auto-pairing would put m8 with m5 and m7 with m6 (strongest with
      // weakest); force the opposite grouping instead.
      groups: [
        [m8.id, m7.id],
        [m6.id, m5.id],
      ],
    });

    const memberIdsOf = (entrant: { members: { membershipId: string }[] }) =>
      entrant.members.map((m) => m.membershipId).sort();
    const teams = tournament.entrants.map(memberIdsOf);
    expect(teams).toContainEqual([m8.id, m7.id].sort());
    expect(teams).toContainEqual([m6.id, m5.id].sort());
  });

  it("rejects a custom grouping that doesn't cover every enrolled member", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      8, 7, 6, 5,
    ]);
    const [m8, m7, m6] = memberships;

    await expect(
      createAndFinalizeTournament({
        clubId: club.id,
        format: "DOUBLES",
        requestedByUserId: memberships[0].userId,
        memberIds: memberships.map((m) => m.id),
        groups: [[m8.id, m7.id], [m6.id]],
      }),
    ).rejects.toThrow(InvalidGroupingError);
  });

  it("rejects finalizing with fewer than 4 enrolled members", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2, 1,
    ]);

    await expect(
      createAndFinalizeTournament({
        clubId: club.id,
        format: "SINGLES",
        requestedByUserId: memberships[0].userId,
        memberIds: memberships.slice(0, 3).map((m) => m.id),
      }),
    ).rejects.toThrow(NotEnoughEnrolledError);
  });

  it("rejects finalizing a tournament that's already ACTIVE", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const tournament = await createAndFinalizeTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
      memberIds: memberships.map((m) => m.id),
    });

    await expect(
      finalizeTournament({
        tournamentId: tournament.id,
        requestedByUserId: memberships[0].userId,
      }),
    ).rejects.toThrow(NotEnrollingError);
  });

  it("rejects finalizing when the requester isn't an admin", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const tournament = await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
    });

    await expect(
      finalizeTournament({
        tournamentId: tournament.id,
        requestedByUserId: memberships[1].userId,
      }),
    ).rejects.toThrow(ForbiddenError);
  });
});

describe("previewFinalizePairing", () => {
  it("previews the auto-paired groups without persisting anything", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const tournament = await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
    });
    for (const m of memberships) {
      await prisma.enrollment.create({
        data: { tournamentId: tournament.id, membershipId: m.id },
      });
    }

    const groups = await previewFinalizePairing({
      tournamentId: tournament.id,
      requestedByUserId: memberships[0].userId,
    });

    expect(groups).toHaveLength(4);
    expect(await prisma.entrant.count({ where: { tournamentId: tournament.id } })).toBe(0);
  });

  it("surfaces NotEnoughEnrolledError when too few have enrolled", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const tournament = await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
    });

    await expect(
      previewFinalizePairing({
        tournamentId: tournament.id,
        requestedByUserId: memberships[0].userId,
      }),
    ).rejects.toThrow(NotEnoughEnrolledError);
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

  it("puts an active tournament ahead of more-recently created enrolling ones", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const requestedByUserId = memberships[0].userId;

    const active = await createAndFinalizeTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId,
      memberIds: memberships.map((m) => m.id),
    });
    const enrolling = await createTournament({
      clubId: club.id,
      format: "DOUBLES",
      requestedByUserId,
    });

    const tournaments = await listTournamentsForClub(club.id);

    expect(tournaments.map((t) => t.id)).toEqual([active.id, enrolling.id]);
  });
});

describe("getTournamentById", () => {
  it("returns the tournament with entrant member names and matches", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);

    const created = await createAndFinalizeTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
      memberIds: memberships.map((m) => m.id),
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
describe("pauseTournament", () => {
  it("pauses an active tournament and archives it afterward", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const tournament = await createAndFinalizeTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
      memberIds: memberships.map((membership) => membership.id),
    });

    const paused = await pauseTournament({
      tournamentId: tournament.id,
      requestedByUserId: memberships[0].userId,
    });
    expect(paused.status).toBe("PAUSED");

    const archived = await cancelTournament({
      tournamentId: tournament.id,
      requestedByUserId: memberships[0].userId,
    });
    expect(archived.status).toBe("CANCELLED");
  });

  it("rejects pausing when the requester is not an active admin", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const tournament = await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
    });
    await prisma.membership.update({
      where: { id: memberships[0].id },
      data: { status: "REMOVED" },
    });

    await expect(
      pauseTournament({
        tournamentId: tournament.id,
        requestedByUserId: memberships[0].userId,
      }),
    ).rejects.toThrow(ForbiddenError);
  });

  it("rejects pausing a completed tournament", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const tournament = await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
    });
    await prisma.tournament.update({
      where: { id: tournament.id },
      data: { status: "COMPLETED" },
    });

    await expect(
      pauseTournament({
        tournamentId: tournament.id,
        requestedByUserId: memberships[0].userId,
      }),
    ).rejects.toThrow(TournamentNotPausableError);
  });
});


describe("cancelTournament", () => {
  it("cancels an ENROLLING tournament when requested by an admin", async () => {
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

  it("cancels an ACTIVE tournament when requested by an admin", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const tournament = await createAndFinalizeTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
      memberIds: memberships.map((m) => m.id),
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
