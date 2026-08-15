import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/prisma";
import { createTournament, getTournamentById } from "./tournamentService";
import { recordMatchResult, ForbiddenError, InvalidScoreError, AlreadyDecidedError } from "./matchService";

async function createClubWithActiveMembers(skillLevels: number[]) {
  const club = await prisma.club.create({
    data: { name: "Test Club", inviteCode: `CODE${Math.random()}` },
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
    memberships.push({ ...membership, user });
  }
  return { club, memberships };
}

describe("recordMatchResult", () => {
  it("records the score and sets the higher-scoring entrant as winner", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const tournament = await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
    });
    const match = tournament.matches[0];
    const playerA = memberships.find(
      (m) => m.id === tournament.entrants.find((e) => e.id === match.entrantAId)!.members[0].membershipId,
    )!;

    const updated = await recordMatchResult({
      matchId: match.id,
      userId: playerA.userId,
      scoreA: 21,
      scoreB: 15,
    });

    expect(updated.scoreA).toBe(21);
    expect(updated.scoreB).toBe(15);
    expect(updated.winnerId).toBe(match.entrantAId);
  });

  it("rejects a match result submitted by someone not in the match and not a club admin", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const tournament = await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
    });
    const match = tournament.matches[0];
    const inMatchMembershipIds = [match.entrantAId, match.entrantBId]
      .map((eId) => tournament.entrants.find((e) => e.id === eId)!.members[0].membershipId);
    const outsider = memberships.find(
      (m) => m.role !== "ADMIN" && !inMatchMembershipIds.includes(m.id),
    )!;

    await expect(
      recordMatchResult({
        matchId: match.id,
        userId: outsider.userId,
        scoreA: 21,
        scoreB: 15,
      }),
    ).rejects.toThrow(ForbiddenError);
  });

  it("rejects equal scores", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const tournament = await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
    });
    const match = tournament.matches[0];

    await expect(
      recordMatchResult({
        matchId: match.id,
        userId: memberships[0].userId,
        scoreA: 21,
        scoreB: 21,
      }),
    ).rejects.toThrow(InvalidScoreError);
  });

  it("rejects recording a result for a match that's already decided", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const tournament = await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
    });
    const match = tournament.matches[0];
    await recordMatchResult({
      matchId: match.id,
      userId: memberships[0].userId,
      scoreA: 21,
      scoreB: 15,
    });

    await expect(
      recordMatchResult({
        matchId: match.id,
        userId: memberships[0].userId,
        scoreA: 15,
        scoreB: 21,
      }),
    ).rejects.toThrow(AlreadyDecidedError);
  });
});

describe("round advancement", () => {
  it("does not create round 2 until every round-1 match has a winner", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const tournament = await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
    });
    const [m0] = tournament.matches;

    await recordMatchResult({
      matchId: m0.id,
      userId: memberships[0].userId,
      scoreA: 21,
      scoreB: 10,
    });

    const afterOneResult = await getTournamentById(tournament.id);
    expect(afterOneResult!.matches).toHaveLength(2);
    expect(afterOneResult!.status).toBe("ACTIVE");
  });

  it("creates round 2 pairing the two round-1 winners once both are decided", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const tournament = await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
    });
    const [m0, m1] = tournament.matches;

    const r0 = await recordMatchResult({
      matchId: m0.id,
      userId: memberships[0].userId,
      scoreA: 21,
      scoreB: 10,
    });
    const r1 = await recordMatchResult({
      matchId: m1.id,
      userId: memberships[0].userId,
      scoreA: 8,
      scoreB: 21,
    });

    const after = await getTournamentById(tournament.id);
    expect(after!.matches).toHaveLength(3);
    const round2 = after!.matches.filter((m) => m.round === 2);
    expect(round2).toHaveLength(1);
    expect([round2[0].entrantAId, round2[0].entrantBId].sort()).toEqual(
      [r0.winnerId, r1.winnerId].sort(),
    );
    expect(after!.status).toBe("ACTIVE");
  });

  it("marks the tournament COMPLETED once the final match is decided", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const tournament = await createTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
    });
    const [m0, m1] = tournament.matches;

    await recordMatchResult({ matchId: m0.id, userId: memberships[0].userId, scoreA: 21, scoreB: 10 });
    await recordMatchResult({ matchId: m1.id, userId: memberships[0].userId, scoreA: 8, scoreB: 21 });

    const afterRound1 = await getTournamentById(tournament.id);
    const finalMatch = afterRound1!.matches.find((m) => m.round === 2)!;

    await recordMatchResult({
      matchId: finalMatch.id,
      userId: memberships[0].userId,
      scoreA: 21,
      scoreB: 18,
    });

    const final = await getTournamentById(tournament.id);
    expect(final!.matches).toHaveLength(3);
    expect(final!.status).toBe("COMPLETED");
  });
});
