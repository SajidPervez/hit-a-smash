import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/prisma";
import { cancelTournament } from "./tournamentService";
import { createAndFinalizeTournament } from "./testHelpers";
import {
  recordGameResult,
  forfeitMatch,
  correctGameResult,
  getGroupStandings,
  NotGroupKnockoutMatchError,
  ForbiddenError,
  InvalidScoreError,
  AlreadyDecidedError,
  InvalidForfeitError,
  TournamentNotActiveError,
  GameNotFoundError,
  CorrectionBlockedError,
} from "./groupMatchService";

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

async function createGroupKnockoutTournament(
  skillLevels: number[],
  cutoff: number,
  bestOf3 = true,
) {
  const { club, memberships } = await createClubWithActiveMembers(skillLevels);
  const tournament = await createAndFinalizeTournament({
    clubId: club.id,
    format: "SINGLES",
    requestedByUserId: memberships[0].userId,
    memberIds: memberships.map((m) => m.id),
    structure: "GROUP_KNOCKOUT",
    knockoutCutoff: cutoff,
    bestOf3,
  });
  return { club, memberships, tournament };
}

describe("recordGameResult", () => {
  it("decides a match 2-0", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 3, 4, 2],
      4,
    );
    const match = tournament.matches[0];
    const admin = memberships[0];

    const first = await recordGameResult({
      matchId: match.id,
      userId: admin.userId,
      scoreA: 21,
      scoreB: 15,
    });
    expect(first.game.gameNumber).toBe(1);
    expect(first.match.winnerId).toBeNull(); // 1-0, not decided yet

    const second = await recordGameResult({
      matchId: match.id,
      userId: admin.userId,
      scoreA: 21,
      scoreB: 10,
    });
    expect(second.game.gameNumber).toBe(2);
    expect(second.match.winnerId).toBe(match.entrantAId); // 2-0, decided
  });

  it("decides a match 2-1 across three games", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 3, 4, 2],
      4,
    );
    const match = tournament.matches[0];
    const admin = memberships[0];

    // A wins game 1, B wins game 2, A wins the decider.
    await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA: 21, scoreB: 15 });
    const afterG2 = await recordGameResult({
      matchId: match.id,
      userId: admin.userId,
      scoreA: 10,
      scoreB: 21,
    });
    expect(afterG2.match.winnerId).toBeNull(); // 1-1, not decided

    const afterG3 = await recordGameResult({
      matchId: match.id,
      userId: admin.userId,
      scoreA: 21,
      scoreB: 18,
    });
    expect(afterG3.match.winnerId).toBe(match.entrantAId);
    expect(afterG3.game.gameNumber).toBe(3);
  });

  it("rejects recording a 4th game once the match is already decided", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 3, 4, 2],
      4,
    );
    const match = tournament.matches[0];
    const admin = memberships[0];

    await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA: 21, scoreB: 10 });
    await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA: 21, scoreB: 10 });

    await expect(
      recordGameResult({ matchId: match.id, userId: admin.userId, scoreA: 21, scoreB: 10 }),
    ).rejects.toThrow(AlreadyDecidedError);
  });

  it("rejects recording a game for a SINGLE_ELIMINATION match", async () => {
    const { club, memberships } = await createClubWithActiveMembers([5, 3, 4, 2]);
    const singleElim = await createAndFinalizeTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
      memberIds: memberships.map((m) => m.id),
    });

    await expect(
      recordGameResult({
        matchId: singleElim.matches[0].id,
        userId: memberships[0].userId,
        scoreA: 21,
        scoreB: 10,
      }),
    ).rejects.toThrow(NotGroupKnockoutMatchError);
  });

  it("rejects an invalid score", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 3, 4, 2],
      4,
    );
    const match = tournament.matches[0];

    await expect(
      recordGameResult({
        matchId: match.id,
        userId: memberships[0].userId,
        scoreA: 21,
        scoreB: 20,
      }),
    ).rejects.toThrow(InvalidScoreError);
  });

  it("rejects a requester who isn't a player in the match or a club admin", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 3, 4, 2],
      4,
    );
    const match = tournament.matches[0];
    const inMatchMembershipIds = [match.entrantAId, match.entrantBId].map(
      (eId) => tournament.entrants.find((e) => e.id === eId)!.members[0].membershipId,
    );
    const outsider = memberships.find(
      (m) => m.role !== "ADMIN" && !inMatchMembershipIds.includes(m.id),
    )!;

    await expect(
      recordGameResult({
        matchId: match.id,
        userId: outsider.userId,
        scoreA: 21,
        scoreB: 10,
      }),
    ).rejects.toThrow(ForbiddenError);
  });

  it("rejects recording a game once the tournament is cancelled", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 3, 4, 2],
      4,
    );
    await cancelTournament({
      tournamentId: tournament.id,
      requestedByUserId: memberships[0].userId,
    });

    await expect(
      recordGameResult({
        matchId: tournament.matches[0].id,
        userId: memberships[0].userId,
        scoreA: 21,
        scoreB: 10,
      }),
    ).rejects.toThrow(TournamentNotActiveError);
  });
  it("rejects recording a game once the tournament is paused", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 3, 4, 2],
      4,
    );
    await prisma.tournament.update({
      where: { id: tournament.id },
      data: { status: "PAUSED" },
    });

    await expect(
      recordGameResult({
        matchId: tournament.matches[0].id,
        userId: memberships[0].userId,
        scoreA: 21,
        scoreB: 10,
      }),
    ).rejects.toThrow(TournamentNotActiveError);
  });
});

describe("forfeitMatch", () => {
  it("records a loss for the forfeiting entrant even with zero games played", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 3, 4, 2],
      4,
    );
    const match = tournament.matches[0];

    const updated = await forfeitMatch({
      matchId: match.id,
      userId: memberships[0].userId,
      forfeitingEntrantId: match.entrantAId,
    });

    expect(updated.winnerId).toBe(match.entrantBId);
    expect(updated.games).toHaveLength(0);
  });

  it("leaves already-recorded games untouched when the match is forfeited afterward", async () => {
    // Game 1 completes normally, then the losing side retires before game 2
    // finishes -- game 1's result should still stand for point ratio.
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 3, 4, 2],
      4,
    );
    const match = tournament.matches[0];
    const admin = memberships[0];

    const { game } = await recordGameResult({
      matchId: match.id,
      userId: admin.userId,
      scoreA: 21,
      scoreB: 15,
    });

    const updated = await forfeitMatch({
      matchId: match.id,
      userId: admin.userId,
      forfeitingEntrantId: match.entrantBId!,
    });

    expect(updated.winnerId).toBe(match.entrantAId);
    expect(updated.games).toHaveLength(1);
    expect(updated.games[0].id).toBe(game.id);
    expect(updated.games[0].scoreA).toBe(21);
    expect(updated.games[0].scoreB).toBe(15);
  });

  it("rejects forfeiting an already-decided match", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 3, 4, 2],
      4,
    );
    const match = tournament.matches[0];
    const admin = memberships[0];
    await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA: 21, scoreB: 10 });
    await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA: 21, scoreB: 10 });

    await expect(
      forfeitMatch({
        matchId: match.id,
        userId: admin.userId,
        forfeitingEntrantId: match.entrantAId,
      }),
    ).rejects.toThrow(AlreadyDecidedError);
  });

  it("rejects a forfeitingEntrantId that isn't a participant in the match", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 3, 4, 2],
      4,
    );
    const match = tournament.matches[0];

    await expect(
      forfeitMatch({
        matchId: match.id,
        userId: memberships[0].userId,
        forfeitingEntrantId: "not-a-real-entrant-id",
      }),
    ).rejects.toThrow(InvalidForfeitError);
  });
});

describe("getGroupStandings", () => {
  // 12 sequential real-network recordGameResult round-trips below (2 games
  // x 6 matches) — needs more headroom than the default 30s test timeout.
  it("computes standings from real recorded match data, matching the pure function's shape", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 4, 3, 2],
      4,
    );
    const admin = memberships[0];

    // Establish a strict total order (entrant at index i always beats
    // entrant at index j when i < j), so every entrant ends with a
    // distinct win count and there's nothing left to tiebreak. Decided by
    // entrant identity, not by which side of a given match is "A" or "B"
    // (round-robin rotates that per match) -- a uniform "A always wins"
    // rule would actually produce a 3-way tie by symmetry, which is not
    // what this test is checking (that's covered exhaustively in
    // groupStandings.test.ts already).
    const entrantRank = new Map(tournament.entrants.map((e, i) => [e.id, i]));
    for (const match of tournament.matches) {
      const aWins = entrantRank.get(match.entrantAId)! < entrantRank.get(match.entrantBId!)!;
      const [scoreA, scoreB] = aWins ? [21, 10] : [10, 21];
      await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA, scoreB });
      await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA, scoreB });
    }

    const { standings, coinTossLog } = await getGroupStandings(tournament.id);

    expect(standings).toHaveLength(4);
    expect(coinTossLog).toHaveLength(0);
    // A strict total order (3, 2, 1, 0 wins), exactly matching entrant
    // creation order since lower index always beat higher index.
    expect(standings.map((s) => s.wins)).toEqual([3, 2, 1, 0]);
    expect(standings.map((s) => s.entrantId)).toEqual(
      tournament.entrants.map((e) => e.id),
    );
    expect(standings.map((s) => s.rank)).toEqual([1, 2, 3, 4]);
    standings.forEach((s) => expect(s.resolvedBy).toBe("wins"));
  }, 120000);
});

describe("knockout bracket auto-generation", () => {
  // 14 sequential real-network round-trips below (6 group matches x2 games,
  // then 1 knockout Final x2 games) -- needs generous headroom.
  it("seeds the bracket for exactly the top knockoutCutoff entrants once the group stage completes, and completes the tournament once the Final is decided", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 4, 3, 2],
      2,
    );
    const admin = memberships[0];
    const entrantRank = new Map(tournament.entrants.map((e, i) => [e.id, i]));
    const groupMatches = tournament.matches;

    for (let i = 0; i < groupMatches.length; i++) {
      const match = groupMatches[i];
      const aWins = entrantRank.get(match.entrantAId)! < entrantRank.get(match.entrantBId!)!;
      const [scoreA, scoreB] = aWins ? [21, 10] : [10, 21];
      await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA, scoreB });
      await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA, scoreB });

      if (i < groupMatches.length - 1) {
        const tooEarly = await prisma.match.count({
          where: { tournamentId: tournament.id, stage: "KNOCKOUT" },
        });
        expect(tooEarly).toBe(0);
      }
    }

    const knockoutMatches = await prisma.match.findMany({
      where: { tournamentId: tournament.id, stage: "KNOCKOUT" },
    });
    expect(knockoutMatches).toHaveLength(1);

    const [top1, top2] = [...tournament.entrants].sort(
      (a, b) => entrantRank.get(a.id)! - entrantRank.get(b.id)!,
    );
    const finalMatch = knockoutMatches[0];
    expect(finalMatch.round).toBe(1);
    expect([finalMatch.entrantAId, finalMatch.entrantBId].sort()).toEqual(
      [top1.id, top2.id].sort(),
    );

    const aWinsFinal =
      entrantRank.get(finalMatch.entrantAId)! < entrantRank.get(finalMatch.entrantBId!)!;
    const [fA, fB] = aWinsFinal ? [21, 10] : [10, 21];
    await recordGameResult({ matchId: finalMatch.id, userId: admin.userId, scoreA: fA, scoreB: fB });
    await recordGameResult({ matchId: finalMatch.id, userId: admin.userId, scoreA: fA, scoreB: fB });

    const finished = await prisma.tournament.findUniqueOrThrow({ where: { id: tournament.id } });
    expect(finished.status).toBe("COMPLETED");
  }, 600000);

  // 12 sequential real-network round-trips below (6 group matches decided
  // via a single forfeitMatch call each, then 2 knockout round-1 matches
  // x2 games, then 1 Final x2 games) -- needs generous headroom.
  it("advances the knockout bracket round by round, also via forfeitMatch deciding a group match", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 4, 3, 2],
      4,
    );
    const admin = memberships[0];
    const entrantRank = new Map(tournament.entrants.map((e, i) => [e.id, i]));

    for (const match of tournament.matches) {
      const forfeiting =
        entrantRank.get(match.entrantAId)! < entrantRank.get(match.entrantBId!)!
          ? match.entrantBId!
          : match.entrantAId;
      await forfeitMatch({ matchId: match.id, userId: admin.userId, forfeitingEntrantId: forfeiting });
    }

    const round1 = await prisma.match.findMany({
      where: { tournamentId: tournament.id, stage: "KNOCKOUT", round: 1 },
      orderBy: { id: "asc" },
    });
    expect(round1).toHaveLength(2);

    let round2 = await prisma.match.findMany({
      where: { tournamentId: tournament.id, stage: "KNOCKOUT", round: 2 },
    });
    expect(round2).toHaveLength(0);

    for (const match of round1) {
      const aWins = entrantRank.get(match.entrantAId)! < entrantRank.get(match.entrantBId!)!;
      const [scoreA, scoreB] = aWins ? [21, 10] : [10, 21];
      await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA, scoreB });
      await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA, scoreB });
    }

    round2 = await prisma.match.findMany({
      where: { tournamentId: tournament.id, stage: "KNOCKOUT", round: 2 },
      orderBy: { id: "asc" },
    });
    expect(round2).toHaveLength(1);

    const midway = await prisma.tournament.findUniqueOrThrow({ where: { id: tournament.id } });
    expect(midway.status).toBe("ACTIVE");

    const final = round2[0];
    const aWinsFinal = entrantRank.get(final.entrantAId)! < entrantRank.get(final.entrantBId!)!;
    const [fA, fB] = aWinsFinal ? [21, 10] : [10, 21];
    await recordGameResult({ matchId: final.id, userId: admin.userId, scoreA: fA, scoreB: fB });
    await recordGameResult({ matchId: final.id, userId: admin.userId, scoreA: fA, scoreB: fB });

    const finished = await prisma.tournament.findUniqueOrThrow({ where: { id: tournament.id } });
    expect(finished.status).toBe("COMPLETED");
  }, 600000);
});

/** Forfeits every match in `matches` per the strict order in `entrantRank` (lower index wins). */
async function forfeitAllByRank(
  matches: { id: string; entrantAId: string; entrantBId: string | null }[],
  entrantRank: Map<string, number>,
  userId: string,
) {
  for (const match of matches) {
    const forfeiting =
      entrantRank.get(match.entrantAId)! < entrantRank.get(match.entrantBId!)!
        ? match.entrantBId!
        : match.entrantAId;
    await forfeitMatch({ matchId: match.id, userId, forfeitingEntrantId: forfeiting });
  }
}

describe("correctGameResult", () => {
  it("corrects a game's score without changing the winner", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 3, 4, 2],
      4,
    );
    const match = tournament.matches[0];
    const admin = memberships[0];

    await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA: 21, scoreB: 10 });
    const { match: decided } = await recordGameResult({
      matchId: match.id,
      userId: admin.userId,
      scoreA: 21,
      scoreB: 10,
    });
    expect(decided.winnerId).toBe(match.entrantAId);

    const corrected = await correctGameResult({
      matchId: match.id,
      gameNumber: 1,
      userId: admin.userId,
      scoreA: 21,
      scoreB: 5,
    });

    expect(corrected.winnerId).toBe(match.entrantAId);
    const game1 = corrected.games.find((g) => g.gameNumber === 1)!;
    expect(game1.scoreA).toBe(21);
    expect(game1.scoreB).toBe(5);
  }, 120000);

  it("corrects a game's score in a way that flips a decided match's winner", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 3, 4, 2],
      4,
    );
    const match = tournament.matches[0];
    const admin = memberships[0];

    // A wins games 1 and 3, B wins game 2 -> 2-1 A.
    await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA: 21, scoreB: 15 });
    await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA: 10, scoreB: 21 });
    const { match: decided } = await recordGameResult({
      matchId: match.id,
      userId: admin.userId,
      scoreA: 21,
      scoreB: 18,
    });
    expect(decided.winnerId).toBe(match.entrantAId);

    // Flip game 3 to B -> now B has games 2 and 3, A only game 1: 2-1 B.
    const corrected = await correctGameResult({
      matchId: match.id,
      gameNumber: 3,
      userId: admin.userId,
      scoreA: 18,
      scoreB: 21,
    });

    expect(corrected.winnerId).toBe(match.entrantBId);
  }, 120000);

  it("reopens a 2-0 match to 1-1 when a game is corrected, and a subsequent recordGameResult lands as game 3", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 3, 4, 2],
      4,
    );
    const match = tournament.matches[0];
    const admin = memberships[0];

    await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA: 21, scoreB: 10 });
    const { match: decided } = await recordGameResult({
      matchId: match.id,
      userId: admin.userId,
      scoreA: 21,
      scoreB: 10,
    });
    expect(decided.winnerId).toBe(match.entrantAId);

    const reopened = await correctGameResult({
      matchId: match.id,
      gameNumber: 1,
      userId: admin.userId,
      scoreA: 10,
      scoreB: 21,
    });
    expect(reopened.winnerId).toBeNull();
    expect(reopened.games).toHaveLength(2);

    const { game } = await recordGameResult({
      matchId: match.id,
      userId: admin.userId,
      scoreA: 21,
      scoreB: 12,
    });
    expect(game.gameNumber).toBe(3);
  }, 120000);

  it("corrects a GROUP-stage game before any knockout bracket exists, with no cascade", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 3, 4, 2],
      4,
    );
    const match = tournament.matches[0];
    const admin = memberships[0];

    await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA: 21, scoreB: 10 });
    await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA: 21, scoreB: 10 });

    const corrected = await correctGameResult({
      matchId: match.id,
      gameNumber: 1,
      userId: admin.userId,
      scoreA: 21,
      scoreB: 3,
    });
    expect(corrected.winnerId).toBe(match.entrantAId);

    const knockoutCount = await prisma.match.count({
      where: { tournamentId: tournament.id, stage: "KNOCKOUT" },
    });
    expect(knockoutCount).toBe(0);
  }, 120000);

  it("regenerates the knockout bracket when a GROUP-stage game is corrected after the bracket already exists", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 4, 3, 2],
      2,
    );
    const admin = memberships[0];
    const entrantRank = new Map(tournament.entrants.map((e, i) => [e.id, i]));
    const [recordedMatch, ...restMatches] = tournament.matches;

    const aWins =
      entrantRank.get(recordedMatch.entrantAId)! < entrantRank.get(recordedMatch.entrantBId!)!;
    const [scoreA, scoreB] = aWins ? [21, 10] : [10, 21];
    await recordGameResult({ matchId: recordedMatch.id, userId: admin.userId, scoreA, scoreB });
    await recordGameResult({ matchId: recordedMatch.id, userId: admin.userId, scoreA, scoreB });
    await forfeitAllByRank(restMatches, entrantRank, admin.userId);

    const originalBracket = await prisma.match.findMany({
      where: { tournamentId: tournament.id, stage: "KNOCKOUT" },
    });
    expect(originalBracket).toHaveLength(1);

    // Score-only correction (same winner, loser's score changed 10 -> 2) --
    // still must regenerate the bracket, since point ratio (which seeding
    // depends on) can change without the winner changing.
    const [correctedScoreA, correctedScoreB] = aWins ? [21, 2] : [2, 21];
    await correctGameResult({
      matchId: recordedMatch.id,
      gameNumber: 1,
      userId: admin.userId,
      scoreA: correctedScoreA,
      scoreB: correctedScoreB,
    });

    const newBracket = await prisma.match.findMany({
      where: { tournamentId: tournament.id, stage: "KNOCKOUT" },
    });
    expect(newBracket).toHaveLength(1);
    expect(newBracket[0].id).not.toBe(originalBracket[0].id);

    const { standings } = await getGroupStandings(tournament.id);
    const [top1, top2] = standings;
    expect([newBracket[0].entrantAId, newBracket[0].entrantBId].sort()).toEqual(
      [top1.entrantId, top2.entrantId].sort(),
    );
  }, 300000);

  it("blocks correcting a GROUP-stage game once a knockout match has already been decided", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 4, 3, 2],
      2,
    );
    const admin = memberships[0];
    const entrantRank = new Map(tournament.entrants.map((e, i) => [e.id, i]));
    const [recordedMatch, ...restMatches] = tournament.matches;

    const aWins =
      entrantRank.get(recordedMatch.entrantAId)! < entrantRank.get(recordedMatch.entrantBId!)!;
    const [scoreA, scoreB] = aWins ? [21, 10] : [10, 21];
    await recordGameResult({ matchId: recordedMatch.id, userId: admin.userId, scoreA, scoreB });
    await recordGameResult({ matchId: recordedMatch.id, userId: admin.userId, scoreA, scoreB });
    await forfeitAllByRank(restMatches, entrantRank, admin.userId);

    const bracket = await prisma.match.findMany({
      where: { tournamentId: tournament.id, stage: "KNOCKOUT" },
    });
    await forfeitMatch({
      matchId: bracket[0].id,
      userId: admin.userId,
      forfeitingEntrantId: bracket[0].entrantAId,
    });

    const [correctedScoreA, correctedScoreB] = aWins ? [21, 2] : [2, 21];
    await expect(
      correctGameResult({
        matchId: recordedMatch.id,
        gameNumber: 1,
        userId: admin.userId,
        scoreA: correctedScoreA,
        scoreB: correctedScoreB,
      }),
    ).rejects.toThrow(CorrectionBlockedError);
  }, 300000);

  it("regenerates the next knockout round once a round-1 game is corrected after both round-1 matches are decided", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 4, 3, 2],
      4,
    );
    const admin = memberships[0];
    const entrantRank = new Map(tournament.entrants.map((e, i) => [e.id, i]));
    await forfeitAllByRank(tournament.matches, entrantRank, admin.userId);

    const round1 = await prisma.match.findMany({
      where: { tournamentId: tournament.id, stage: "KNOCKOUT", round: 1 },
      orderBy: { id: "asc" },
    });
    expect(round1).toHaveLength(2);
    const [matchToCorrect, otherMatch] = round1;

    // Decide matchToCorrect 2-1 (A,B,A) so a single game-3 correction can
    // flip its winner later.
    await recordGameResult({ matchId: matchToCorrect.id, userId: admin.userId, scoreA: 21, scoreB: 15 });
    await recordGameResult({ matchId: matchToCorrect.id, userId: admin.userId, scoreA: 10, scoreB: 21 });
    await recordGameResult({ matchId: matchToCorrect.id, userId: admin.userId, scoreA: 21, scoreB: 18 });

    // Correcting a game before round 1 is fully complete: no round 2 yet,
    // so no cascade -- a harmless score-only correction should succeed.
    const stillOpen = await correctGameResult({
      matchId: matchToCorrect.id,
      gameNumber: 1,
      userId: admin.userId,
      scoreA: 21,
      scoreB: 12,
    });
    expect(stillOpen.winnerId).toBe(matchToCorrect.entrantAId);

    const otherAWins =
      entrantRank.get(otherMatch.entrantAId)! < entrantRank.get(otherMatch.entrantBId!)!;
    const [oA, oB] = otherAWins ? [21, 10] : [10, 21];
    await recordGameResult({ matchId: otherMatch.id, userId: admin.userId, scoreA: oA, scoreB: oB });
    await recordGameResult({ matchId: otherMatch.id, userId: admin.userId, scoreA: oA, scoreB: oB });

    const originalFinal = await prisma.match.findMany({
      where: { tournamentId: tournament.id, stage: "KNOCKOUT", round: 2 },
    });
    expect(originalFinal).toHaveLength(1);

    // Flip game 3 of matchToCorrect -> its winner changes.
    const corrected = await correctGameResult({
      matchId: matchToCorrect.id,
      gameNumber: 3,
      userId: admin.userId,
      scoreA: 18,
      scoreB: 21,
    });
    expect(corrected.winnerId).toBe(matchToCorrect.entrantBId);

    const newFinal = await prisma.match.findMany({
      where: { tournamentId: tournament.id, stage: "KNOCKOUT", round: 2 },
    });
    expect(newFinal).toHaveLength(1);
    expect(newFinal[0].id).not.toBe(originalFinal[0].id);
    expect([newFinal[0].entrantAId, newFinal[0].entrantBId]).toContain(
      matchToCorrect.entrantBId,
    );
  }, 600000);

  it("blocks correcting a round-1 knockout game once round 2 has already been decided", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 4, 3, 2],
      4,
    );
    const admin = memberships[0];
    const entrantRank = new Map(tournament.entrants.map((e, i) => [e.id, i]));
    await forfeitAllByRank(tournament.matches, entrantRank, admin.userId);

    const round1 = await prisma.match.findMany({
      where: { tournamentId: tournament.id, stage: "KNOCKOUT", round: 1 },
      orderBy: { id: "asc" },
    });
    const [matchToCorrect, ...otherRound1Matches] = round1;

    // matchToCorrect is decided via recordGameResult so it actually has a
    // Game to correct (a forfeited match, per forfeitMatch's own tests,
    // never gets a Game row at all).
    const aWins =
      entrantRank.get(matchToCorrect.entrantAId)! < entrantRank.get(matchToCorrect.entrantBId!)!;
    const [scoreA, scoreB] = aWins ? [21, 10] : [10, 21];
    await recordGameResult({ matchId: matchToCorrect.id, userId: admin.userId, scoreA, scoreB });
    await recordGameResult({ matchId: matchToCorrect.id, userId: admin.userId, scoreA, scoreB });
    await forfeitAllByRank(otherRound1Matches, entrantRank, admin.userId);

    const round2 = await prisma.match.findMany({
      where: { tournamentId: tournament.id, stage: "KNOCKOUT", round: 2 },
    });
    expect(round2).toHaveLength(1);
    await forfeitMatch({
      matchId: round2[0].id,
      userId: admin.userId,
      forfeitingEntrantId: round2[0].entrantAId,
    });

    const [correctedScoreA, correctedScoreB] = aWins ? [21, 2] : [2, 21];
    await expect(
      correctGameResult({
        matchId: matchToCorrect.id,
        gameNumber: 1,
        userId: admin.userId,
        scoreA: correctedScoreA,
        scoreB: correctedScoreB,
      }),
    ).rejects.toThrow(CorrectionBlockedError);
  }, 300000);

  it("rejects correcting an unknown gameNumber", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 3, 4, 2],
      4,
    );
    const match = tournament.matches[0];
    const admin = memberships[0];
    await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA: 21, scoreB: 10 });

    await expect(
      correctGameResult({
        matchId: match.id,
        gameNumber: 5,
        userId: admin.userId,
        scoreA: 21,
        scoreB: 10,
      }),
    ).rejects.toThrow(GameNotFoundError);
  }, 120000);

  it("rejects an invalid score", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 3, 4, 2],
      4,
    );
    const match = tournament.matches[0];
    const admin = memberships[0];
    await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA: 21, scoreB: 10 });

    await expect(
      correctGameResult({
        matchId: match.id,
        gameNumber: 1,
        userId: admin.userId,
        scoreA: 21,
        scoreB: 20,
      }),
    ).rejects.toThrow(InvalidScoreError);
  }, 120000);

  it("rejects a requester who isn't a player in the match or a club admin", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 3, 4, 2],
      4,
    );
    const match = tournament.matches[0];
    const admin = memberships[0];
    await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA: 21, scoreB: 10 });

    const inMatchMembershipIds = [match.entrantAId, match.entrantBId].map(
      (eId) => tournament.entrants.find((e) => e.id === eId)!.members[0].membershipId,
    );
    const outsider = memberships.find(
      (m) => m.role !== "ADMIN" && !inMatchMembershipIds.includes(m.id),
    )!;

    await expect(
      correctGameResult({
        matchId: match.id,
        gameNumber: 1,
        userId: outsider.userId,
        scoreA: 21,
        scoreB: 10,
      }),
    ).rejects.toThrow(ForbiddenError);
  }, 120000);
});

describe("single-game group matches (bestOf3 off)", () => {
  it("decides the match after one game when bestOf3 is off", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 3, 4, 2],
      4,
      false,
    );
    const match = tournament.matches[0];
    const admin = memberships[0];

    const { match: decided } = await recordGameResult({
      matchId: match.id,
      userId: admin.userId,
      scoreA: 21,
      scoreB: 15,
    });

    expect(decided.winnerId).toBe(match.entrantAId);
    expect(decided.games).toHaveLength(1);
    expect(
      (await getGroupStandings(tournament.id)).standings.length,
    ).toBeGreaterThan(0);
  }, 120000);

  it("rejects a second game — the single game already decided the match", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 3, 4, 2],
      4,
      false,
    );
    const match = tournament.matches[0];
    const admin = memberships[0];
    await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA: 21, scoreB: 10 });

    await expect(
      recordGameResult({ matchId: match.id, userId: admin.userId, scoreA: 21, scoreB: 15 }),
    ).rejects.toThrow(AlreadyDecidedError);
  }, 120000);

  it("lets a correction flip the winner of a single-game match", async () => {
    const { memberships, tournament } = await createGroupKnockoutTournament(
      [5, 3, 4, 2],
      4,
      false,
    );
    const match = tournament.matches[0];
    const admin = memberships[0];
    await recordGameResult({ matchId: match.id, userId: admin.userId, scoreA: 21, scoreB: 15 });

    const corrected = await correctGameResult({
      matchId: match.id,
      gameNumber: 1,
      userId: admin.userId,
      scoreA: 10,
      scoreB: 21,
    });

    expect(corrected.winnerId).toBe(match.entrantBId);
    expect(corrected.games[0].scoreA).toBe(10);
    expect(corrected.games[0].scoreB).toBe(21);
  }, 120000);
});
