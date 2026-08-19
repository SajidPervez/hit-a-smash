import { prisma } from "@/lib/prisma";
import {
  MembershipRole,
  TournamentStatus,
  TournamentStructure,
} from "@/generated/prisma/enums";
import { createRoundMatches } from "./tournamentService";
import { isValidBadmintonScore } from "./scoreValidation";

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
    super(`Tournament ${tournamentId} was cancelled and its matches are frozen`);
    this.name = "TournamentNotActiveError";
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
    entrantA: { members: { membership: { userId: string } }[] };
    entrantB: { members: { membership: { userId: string } }[] } | null;
    tournament: { clubId: string };
  },
): Promise<boolean> {
  const participantUserIds = [
    ...match.entrantA.members.map((m) => m.membership.userId),
    ...(match.entrantB?.members.map((m) => m.membership.userId) ?? []),
  ];
  if (participantUserIds.includes(userId)) return true;

  const adminMembership = await prisma.membership.findUnique({
    where: {
      userId_clubId: { userId, clubId: match.tournament.clubId },
    },
  });
  return adminMembership?.role === MembershipRole.ADMIN;
}

export async function recordMatchResult(input: {
  matchId: string;
  userId: string;
  scoreA: number;
  scoreB: number;
}) {
  const match = await prisma.match.findUnique({
    where: { id: input.matchId },
    include: matchWithParticipantsInclude,
  });
  if (!match) {
    throw new MatchNotFoundError(input.matchId);
  }
  if (match.tournament.structure !== TournamentStructure.SINGLE_ELIMINATION) {
    throw new NotSingleEliminationMatchError(input.matchId);
  }
  if (match.tournament.status === TournamentStatus.CANCELLED) {
    throw new TournamentNotActiveError(match.tournamentId);
  }
  if (match.winnerId) {
    throw new AlreadyDecidedError(input.matchId);
  }
  if (!(await canRecordResult(input.userId, match))) {
    throw new ForbiddenError();
  }
  assertValidScore(input.scoreA, input.scoreB);

  const winnerId =
    input.scoreA > input.scoreB ? match.entrantAId : match.entrantBId!;

  const updated = await prisma.match.update({
    where: { id: input.matchId },
    data: { scoreA: input.scoreA, scoreB: input.scoreB, winnerId },
  });

  await advanceRoundIfComplete(match.tournamentId, match.round);

  return updated;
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
  const match = await prisma.match.findUnique({
    where: { id: input.matchId },
    include: matchWithParticipantsInclude,
  });
  if (!match) {
    throw new MatchNotFoundError(input.matchId);
  }
  if (match.tournament.structure !== TournamentStructure.SINGLE_ELIMINATION) {
    throw new NotSingleEliminationMatchError(input.matchId);
  }
  if (match.tournament.status === TournamentStatus.CANCELLED) {
    throw new TournamentNotActiveError(match.tournamentId);
  }
  if (!match.winnerId) {
    throw new NotDecidedYetError(input.matchId);
  }
  if (!(await canRecordResult(input.userId, match))) {
    throw new ForbiddenError();
  }
  assertValidScore(input.scoreA, input.scoreB);

  const nextRoundMatches = await prisma.match.findMany({
    where: { tournamentId: match.tournamentId, round: match.round + 1 },
  });
  if (nextRoundMatches.some((m) => m.winnerId)) {
    throw new CorrectionBlockedError(input.matchId);
  }
  if (nextRoundMatches.length > 0) {
    await prisma.match.deleteMany({
      where: { id: { in: nextRoundMatches.map((m) => m.id) } },
    });
  }

  const winnerId =
    input.scoreA > input.scoreB ? match.entrantAId : match.entrantBId!;

  const updated = await prisma.match.update({
    where: { id: input.matchId },
    data: { scoreA: input.scoreA, scoreB: input.scoreB, winnerId },
  });

  await advanceRoundIfComplete(match.tournamentId, match.round);

  return updated;
}

/**
 * If every match in `round` now has a winner, either builds round+1 by
 * pairing winners in bracket order (odd count -> trailing bye), or, if
 * only one winner remains, marks the tournament COMPLETED.
 */
async function advanceRoundIfComplete(tournamentId: string, round: number) {
  const roundMatches = await prisma.match.findMany({
    where: { tournamentId, round },
    orderBy: { id: "asc" },
  });
  if (roundMatches.some((m) => !m.winnerId)) return;

  const winners = roundMatches.map((m) => m.winnerId!);

  if (winners.length === 1) {
    await prisma.tournament.update({
      where: { id: tournamentId },
      data: { status: TournamentStatus.COMPLETED },
    });
    return;
  }

  const nextRoundPairs: Array<[string, string | null]> = [];
  for (let i = 0; i < Math.floor(winners.length / 2); i++) {
    nextRoundPairs.push([winners[2 * i], winners[2 * i + 1]]);
  }
  if (winners.length % 2 === 1) {
    nextRoundPairs.push([winners[winners.length - 1], null]);
  }

  await createRoundMatches(prisma, tournamentId, round + 1, nextRoundPairs);
}
