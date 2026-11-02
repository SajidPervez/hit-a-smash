import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import {
  MembershipRole,
  MembershipStatus,
  TournamentStatus,
  TournamentStructure,
} from "@/generated/prisma/enums";
import { createRoundMatches } from "./tournamentService";
import {
  scheduleMatchResultNotice,
  scheduleRoundGeneratedNotice,
} from "./matchNotifications";
import {
  upsertMatchCompletedActivity,
  upsertTournamentCompletedActivity,
} from "@/server/activity/activityService";

/** Fires the TOURNAMENT_COMPLETED activity when a match decision just
 * completed the tournament (the deciding match is its final). */
async function upsertTournamentCompletedIfJustFinished(
  tx: Prisma.TransactionClient,
  tournamentId: string,
  decidedMatch: { id: string },
) {
  const tournament = await tx.tournament.findUnique({
    where: { id: tournamentId },
    select: { status: true },
  });
  if (tournament?.status === TournamentStatus.COMPLETED) {
    await upsertTournamentCompletedActivity(tx, tournamentId, decidedMatch.id);
  }
}
import { isValidBadmintonScore } from "./scoreValidation";
import { assertMatchNotHeld } from "@/server/clubs/matchHolds";
import { runSerializableTransaction } from "@/server/db/serializableTransaction";

type MatchDb = Pick<typeof prisma, "membership">;

export class MatchNotFoundError extends Error {
  constructor(matchId: string) {
    super(`No match found with id: ${matchId}`);
    this.name = "MatchNotFoundError";
  }
}

export class ForbiddenError extends Error {
  constructor() {
    super(
      "Only a player in this match or a club admin can record its result",
    );
    this.name = "ForbiddenError";
  }
}

export class InvalidScoreError extends Error {
  constructor() {
    super(
      "Not a valid badminton score: win to 21 by 2, or to 30 (sudden death)",
    );
    this.name = "InvalidScoreError";
  }
}

export class AlreadyDecidedError extends Error {
  constructor(matchId: string) {
    super(`Match ${matchId} already has a recorded result`);
    this.name = "AlreadyDecidedError";
  }
}

export class NotDecidedYetError extends Error {
  constructor(matchId: string) {
    super(`Match ${matchId} hasn't been decided yet — nothing to correct`);
    this.name = "NotDecidedYetError";
  }
}

export class CorrectionBlockedError extends Error {
  constructor(matchId: string) {
    super(
      `Match ${matchId} can't be corrected — a later round has already been decided based on its result`,
    );
    this.name = "CorrectionBlockedError";
  }
}

export class TournamentNotActiveError extends Error {
  constructor(tournamentId: string) {
    super(`Tournament ${tournamentId} is paused or cancelled and its matches are frozen`);
  }
}

export class NotSingleEliminationMatchError extends Error {
  constructor(matchId: string) {
    super(
      `Match ${matchId} belongs to a GROUP_KNOCKOUT tournament — record its result via recordGameResult instead`,
    );
    this.name = "NotSingleEliminationMatchError";
  }
}

export const matchWithParticipantsInclude = {
  entrantA: { include: { members: { include: { membership: true } } } },
  entrantB: { include: { members: { include: { membership: true } } } },
  tournament: true,
} as const;

export async function canRecordResult(
  userId: string,
  match: {
    entrantA: {
      members: { membership: { userId: string; status: MembershipStatus } }[];
    };
    entrantB: {
      members: { membership: { userId: string; status: MembershipStatus } }[];
    } | null;
    tournament: { clubId: string };
  },
  db: MatchDb = prisma,
): Promise<boolean> {
  const participantMemberships = [
    ...match.entrantA.members.map((m) => m.membership),
    ...(match.entrantB?.members.map((m) => m.membership) ?? []),
  ];
  if (
    participantMemberships.some(
      (membership) =>
        membership.userId === userId &&
        membership.status === MembershipStatus.ACTIVE,
    )
  ) {
    return true;
  }

  const adminMembership = await db.membership.findUnique({
    where: {
      userId_clubId: { userId, clubId: match.tournament.clubId },
    },
  });
  return (
    adminMembership?.role === MembershipRole.ADMIN &&
    adminMembership.status === MembershipStatus.ACTIVE
  );
}

export async function recordMatchResult(input: {
  matchId: string;
  userId: string;
  scoreA: number;
  scoreB: number;
  /** A club admin may score a match that is waiting on another of a player's. */
  overrideHold?: boolean;
}) {
  assertValidScore(input.scoreA, input.scoreB);

  // Reset at the start of every attempt: serializable transactions retry.
  let generatedMatchIds: string[] = [];
  const savedMatch = await runSerializableTransaction(async (tx) => {
    generatedMatchIds = [];
    const match = await tx.match.findUnique({
      where: { id: input.matchId },
      include: matchWithParticipantsInclude,
    });
    if (!match) {
      throw new MatchNotFoundError(input.matchId);
    }
    if (match.tournament.structure !== TournamentStructure.SINGLE_ELIMINATION) {
      throw new NotSingleEliminationMatchError(input.matchId);
    }
    if (
      match.tournament.status === TournamentStatus.CANCELLED ||
      match.tournament.status === TournamentStatus.PAUSED
    ) {
      throw new TournamentNotActiveError(match.tournamentId);
    }
    if (match.winnerId) {
      throw new AlreadyDecidedError(input.matchId);
    }
    if (!(await canRecordResult(input.userId, match, tx))) {
      throw new ForbiddenError();
    }
    await assertMatchNotHeld(tx, {
      clubId: match.tournament.clubId,
      matchId: input.matchId,
      userId: input.userId,
      override: input.overrideHold,
    });

    const winnerId =
      input.scoreA > input.scoreB ? match.entrantAId : match.entrantBId!;
    const updatedCount = await tx.match.updateMany({
      where: { id: input.matchId, winnerId: null },
      data: {
        scoreA: input.scoreA,
        scoreB: input.scoreB,
        winnerId,
        resultRecordedAt: new Date(),
      },
    });
    if (updatedCount.count === 0) {
      const decidedMatch = await tx.match.findUnique({
        where: { id: input.matchId },
      });
      if (decidedMatch?.winnerId) {
        throw new AlreadyDecidedError(input.matchId);
      }
      throw new MatchNotFoundError(input.matchId);
    }

    generatedMatchIds = await advanceRoundIfComplete(
      tx,
      match.tournamentId,
      match.round,
    );
    const savedMatch = await tx.match.findUniqueOrThrow({
      where: { id: input.matchId },
    });
    await upsertMatchCompletedActivity(tx, savedMatch);
    await upsertTournamentCompletedIfJustFinished(
      tx,
      match.tournamentId,
      savedMatch,
    );
    return savedMatch;
  });

  // Committed: tell the two sides, and anyone in a newly drawn round.
  await scheduleMatchResultNotice(savedMatch.id, "recorded");
  await scheduleRoundGeneratedNotice(generatedMatchIds);
  return savedMatch;
}


function assertValidScore(scoreA: number, scoreB: number) {
  const winnerScore = Math.max(scoreA, scoreB);
  const loserScore = Math.min(scoreA, scoreB);
  if (!isValidBadmintonScore(winnerScore, loserScore)) {
    throw new InvalidScoreError();
  }
}

/**
 * Corrects an already-decided match's score/winner. Allowed only if
 * nothing downstream has been decided based on the old result yet: if
 * round+1 exists and is still fully undecided, it's deleted and
 * regenerated from the corrected outcome; if round+1 doesn't exist at
 * all, the correction is a simple in-place update.
 */
export async function correctMatchResult(input: {
  matchId: string;
  userId: string;
  scoreA: number;
  scoreB: number;
}) {
  assertValidScore(input.scoreA, input.scoreB);

  let generatedMatchIds: string[] = [];
  const savedMatch = await runSerializableTransaction(async (tx) => {
    generatedMatchIds = [];
    const match = await tx.match.findUnique({
      where: { id: input.matchId },
      include: matchWithParticipantsInclude,
    });
    if (!match) {
      throw new MatchNotFoundError(input.matchId);
    }
    if (match.tournament.structure !== TournamentStructure.SINGLE_ELIMINATION) {
      throw new NotSingleEliminationMatchError(input.matchId);
    }
    if (
      match.tournament.status === TournamentStatus.CANCELLED ||
      match.tournament.status === TournamentStatus.PAUSED
    ) {
      throw new TournamentNotActiveError(match.tournamentId);
    }
    if (!match.winnerId) {
      throw new NotDecidedYetError(input.matchId);
    }
    if (!(await canRecordResult(input.userId, match, tx))) {
      throw new ForbiddenError();
    }

    const nextRoundMatches = await tx.match.findMany({
      where: { tournamentId: match.tournamentId, round: match.round + 1 },
    });
    if (nextRoundMatches.some((nextMatch) => nextMatch.winnerId)) {
      throw new CorrectionBlockedError(input.matchId);
    }
    if (nextRoundMatches.length > 0) {
      const nextIds = nextRoundMatches.map((nextMatch) => nextMatch.id);
      await tx.matchLineup.deleteMany({ where: { matchId: { in: nextIds } } });
      await tx.matchSubstitution.deleteMany({ where: { matchId: { in: nextIds } } });
      await tx.match.deleteMany({ where: { id: { in: nextIds } } });
    }

    const winnerId =
      input.scoreA > input.scoreB ? match.entrantAId : match.entrantBId!;
    const updatedCount = await tx.match.updateMany({
      where: { id: input.matchId, winnerId: { not: null } },
      data: { scoreA: input.scoreA, scoreB: input.scoreB, winnerId },
    });
    if (updatedCount.count === 0) {
      const currentMatch = await tx.match.findUnique({
        where: { id: input.matchId },
      });
      if (!currentMatch) {
        throw new MatchNotFoundError(input.matchId);
      }
      throw new NotDecidedYetError(input.matchId);
    }

    generatedMatchIds = await advanceRoundIfComplete(
      tx,
      match.tournamentId,
      match.round,
    );
    const savedMatch = await tx.match.findUniqueOrThrow({
      where: { id: input.matchId },
    });
    await upsertMatchCompletedActivity(tx, savedMatch);
    await upsertTournamentCompletedIfJustFinished(
      tx,
      match.tournamentId,
      savedMatch,
    );
    return savedMatch;
  });

  await scheduleMatchResultNotice(savedMatch.id, "corrected");
  await scheduleRoundGeneratedNotice(generatedMatchIds);
  return savedMatch;
}

/**
 * If every match in `round` now has a winner, either builds round+1 by
 * pairing winners in bracket order (odd count -> trailing bye), or, if
 * only one winner remains, marks the tournament COMPLETED.
 */
async function advanceRoundIfComplete(
  tx: Prisma.TransactionClient,
  tournamentId: string,
  round: number,
): Promise<string[]> {
  const roundMatches = await tx.match.findMany({
    where: { tournamentId, round },
    orderBy: { id: "asc" },
  });
  if (roundMatches.some((match) => !match.winnerId)) return [];

  const winners = roundMatches.map((match) => match.winnerId!);

  if (winners.length === 1) {
    await tx.tournament.updateMany({
      where: {
        id: tournamentId,
        status: { notIn: [TournamentStatus.COMPLETED, TournamentStatus.CANCELLED] },
      },
      data: { status: TournamentStatus.COMPLETED },
    });
    await upsertTournamentCompletedActivity(tx, tournamentId, roundMatches[0].id);
    return [];
  }

  const targetRoundMatches = await tx.match.count({
    where: { tournamentId, round: round + 1 },
  });
  if (targetRoundMatches > 0) return [];

  const nextRoundPairs: Array<[string, string | null]> = [];
  for (let i = 0; i < Math.floor(winners.length / 2); i++) {
    nextRoundPairs.push([winners[2 * i], winners[2 * i + 1]]);
  }
  if (winners.length % 2 === 1) {
    nextRoundPairs.push([winners[winners.length - 1], null]);
  }

  return createRoundMatches(tx, tournamentId, round + 1, nextRoundPairs);
}
