import { prisma } from "@/lib/prisma";
import { MatchSide, TournamentStatus, TournamentStructure } from "@/generated/prisma/enums";
import { isValidBadmintonScore } from "./scoreValidation";
import { canRecordResult, matchWithParticipantsInclude } from "./matchService";
import { computeGroupStandings, type GroupMatchResult } from "./groupStandings";

export class MatchNotFoundError extends Error {
  constructor(matchId: string) {
    super(`No match found with id: ${matchId}`);
    this.name = "MatchNotFoundError";
  }
}

export class TournamentNotFoundError extends Error {
  constructor(tournamentId: string) {
    super(`No tournament found with id: ${tournamentId}`);
    this.name = "TournamentNotFoundError";
  }
}

export class NotGroupKnockoutMatchError extends Error {
  constructor(matchId: string) {
    super(`Match ${matchId} doesn't belong to a GROUP_KNOCKOUT tournament`);
    this.name = "NotGroupKnockoutMatchError";
  }
}

export class NotGroupKnockoutTournamentError extends Error {
  constructor(tournamentId: string) {
    super(`Tournament ${tournamentId} isn't a GROUP_KNOCKOUT tournament`);
    this.name = "NotGroupKnockoutTournamentError";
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

export class NoOpponentError extends Error {
  constructor(matchId: string) {
    super(`Match ${matchId} has no opponent (a Rest round) and can't be scored`);
    this.name = "NoOpponentError";
  }
}

export class InvalidForfeitError extends Error {
  constructor(matchId: string, entrantId: string) {
    super(`Entrant ${entrantId} isn't a participant in match ${matchId}`);
    this.name = "InvalidForfeitError";
  }
}

export class TournamentNotActiveError extends Error {
  constructor(tournamentId: string) {
    super(`Tournament ${tournamentId} was cancelled and its matches are frozen`);
    this.name = "TournamentNotActiveError";
  }
}

const matchWithGamesInclude = {
  ...matchWithParticipantsInclude,
  games: true,
} as const;

async function loadGroupKnockoutMatch(matchId: string) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: matchWithGamesInclude,
  });
  if (!match) {
    throw new MatchNotFoundError(matchId);
  }
  if (match.tournament.structure !== TournamentStructure.GROUP_KNOCKOUT) {
    throw new NotGroupKnockoutMatchError(matchId);
  }
  if (match.tournament.status === TournamentStatus.CANCELLED) {
    throw new TournamentNotActiveError(match.tournamentId);
  }
  return match;
}

function assertValidScore(scoreA: number, scoreB: number) {
  const winnerScore = Math.max(scoreA, scoreB);
  const loserScore = Math.min(scoreA, scoreB);
  if (!isValidBadmintonScore(winnerScore, loserScore)) {
    throw new InvalidScoreError();
  }
}

/**
 * Records the final score of the next game in a group-stage or knockout
 * Match (best of 3 — direct score entry only, no live point-by-point
 * scoring in this phase). Sets Match.winnerId once either side reaches 2
 * games won.
 */
export async function recordGameResult(input: {
  matchId: string;
  userId: string;
  scoreA: number;
  scoreB: number;
}) {
  const match = await loadGroupKnockoutMatch(input.matchId);
  if (match.winnerId) {
    throw new AlreadyDecidedError(input.matchId);
  }
  if (!match.entrantBId) {
    throw new NoOpponentError(input.matchId);
  }
  if (!(await canRecordResult(input.userId, match))) {
    throw new ForbiddenError();
  }
  assertValidScore(input.scoreA, input.scoreB);

  const winnerSide = input.scoreA > input.scoreB ? MatchSide.A : MatchSide.B;
  const gameNumber = match.games.length + 1;

  const game = await prisma.game.create({
    data: {
      matchId: input.matchId,
      gameNumber,
      scoreA: input.scoreA,
      scoreB: input.scoreB,
      winnerSide,
    },
  });

  const allGames = [...match.games, game];
  const aWins = allGames.filter((g) => g.winnerSide === MatchSide.A).length;
  const bWins = allGames.filter((g) => g.winnerSide === MatchSide.B).length;

  let updatedMatch = match;
  if (aWins === 2 || bWins === 2) {
    const winnerId = aWins === 2 ? match.entrantAId : match.entrantBId;
    updatedMatch = await prisma.match.update({
      where: { id: input.matchId },
      data: { winnerId },
      include: matchWithGamesInclude,
    });
  }

  return { match: updatedMatch, game };
}

/**
 * Records a mid-match retirement as a loss for `forfeitingEntrantId`,
 * regardless of games already won. Any already-recorded Games are left
 * untouched — they still count toward point ratio (see CONTEXT.md's
 * Forfeit entry). Since this phase only supports direct score entry (no
 * live point-by-point scoring), there's never a partial, unfinished Game
 * sitting in the database to discard — that half of the Forfeit rule
 * only becomes relevant once live scoring exists.
 */
export async function forfeitMatch(input: {
  matchId: string;
  userId: string;
  forfeitingEntrantId: string;
}) {
  const match = await loadGroupKnockoutMatch(input.matchId);
  if (match.winnerId) {
    throw new AlreadyDecidedError(input.matchId);
  }
  if (!match.entrantBId) {
    throw new NoOpponentError(input.matchId);
  }
  if (!(await canRecordResult(input.userId, match))) {
    throw new ForbiddenError();
  }
  if (
    input.forfeitingEntrantId !== match.entrantAId &&
    input.forfeitingEntrantId !== match.entrantBId
  ) {
    throw new InvalidForfeitError(input.matchId, input.forfeitingEntrantId);
  }

  const winnerId =
    input.forfeitingEntrantId === match.entrantAId
      ? match.entrantBId
      : match.entrantAId;

  return prisma.match.update({
    where: { id: input.matchId },
    data: { winnerId },
    include: matchWithGamesInclude,
  });
}

/**
 * Read-only: computes current BWF-style standings for a GROUP_KNOCKOUT
 * tournament from its decided matches so far. Does not trigger knockout
 * bracket generation (a later phase).
 */
export async function getGroupStandings(tournamentId: string) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: tournamentId },
  });
  if (!tournament) {
    throw new TournamentNotFoundError(tournamentId);
  }
  if (tournament.structure !== TournamentStructure.GROUP_KNOCKOUT) {
    throw new NotGroupKnockoutTournamentError(tournamentId);
  }

  const [entrants, decidedMatches] = await Promise.all([
    prisma.entrant.findMany({ where: { tournamentId } }),
    prisma.match.findMany({
      where: { tournamentId, winnerId: { not: null }, entrantBId: { not: null } },
      include: { games: { orderBy: { gameNumber: "asc" } } },
    }),
  ]);

  const results: GroupMatchResult[] = decidedMatches.map((m) => ({
    entrantAId: m.entrantAId,
    entrantBId: m.entrantBId!,
    winnerId: m.winnerId!,
    games: m.games.map((g) => ({ scoreA: g.scoreA, scoreB: g.scoreB })),
  }));

  return computeGroupStandings({
    tournamentId,
    entrantIds: entrants.map((e) => e.id),
    results,
  });
}
