import { prisma } from "@/lib/prisma";
import {
  MatchSide,
  MatchStage,
  TournamentStatus,
  TournamentStructure,
} from "@/generated/prisma/enums";
import { isValidBadmintonScore } from "./scoreValidation";
import { canRecordResult, matchWithParticipantsInclude } from "./matchService";
import { createRoundMatches } from "./tournamentService";
import { computeGroupStandings, type GroupMatchResult } from "./groupStandings";
import { seedKnockoutBracket } from "./knockoutSeeding";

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

export class GameNotFoundError extends Error {
  constructor(matchId: string, gameNumber: number) {
    super(`Match ${matchId} has no recorded game #${gameNumber}`);
    this.name = "GameNotFoundError";
  }
}

export class CorrectionBlockedError extends Error {
  constructor(matchId: string) {
    super(
      `Match ${matchId} can't be corrected — downstream matches generated from its result have already been decided`,
    );
    this.name = "CorrectionBlockedError";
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
 * Called after a GROUP-stage match is decided. If every GROUP-stage match
 * for the tournament now has a winner, computes final standings, seeds the
 * knockout bracket from the top `knockoutCutoff` ranked entrants, and
 * creates round-1 KNOCKOUT-stage matches. No-op otherwise.
 */
async function maybeGenerateKnockoutBracket(tournamentId: string) {
  const groupMatches = await prisma.match.findMany({
    where: { tournamentId, stage: MatchStage.GROUP },
  });
  if (groupMatches.length === 0 || groupMatches.some((m) => !m.winnerId)) {
    return;
  }

  const { standings } = await getGroupStandings(tournamentId);
  const tournament = await prisma.tournament.findUniqueOrThrow({
    where: { id: tournamentId },
  });
  const rankedEntrantIds = standings
    .slice(0, tournament.knockoutCutoff!)
    .map((s) => s.entrantId);
  const pairs = seedKnockoutBracket(rankedEntrantIds);

  await prisma.$transaction(
    async (tx) => {
      await createRoundMatches(tx, tournamentId, 1, pairs, MatchStage.KNOCKOUT);
    },
    // Mirrors finalizeTournament's generous timeout for this session's
    // observed Neon latency — up to knockoutCutoff/2 sequential inserts.
    { timeout: 60000 },
  );
}

/**
 * Called after a KNOCKOUT-stage match is decided. If every KNOCKOUT-stage
 * match in `round` now has a winner, either marks the tournament COMPLETED
 * (the Final just finished) or generates the next round pairing the
 * winners. A GROUP_KNOCKOUT bracket is always seeded from a power-of-2
 * knockoutCutoff, so round sizes always halve cleanly — no odd-count/bye
 * handling is needed here, unlike single-elimination's advanceRoundIfComplete.
 */
async function maybeAdvanceKnockoutRound(tournamentId: string, round: number) {
  const roundMatches = await prisma.match.findMany({
    where: { tournamentId, round, stage: MatchStage.KNOCKOUT },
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
  for (let i = 0; i < winners.length / 2; i++) {
    nextRoundPairs.push([winners[2 * i], winners[2 * i + 1]]);
  }

  await createRoundMatches(prisma, tournamentId, round + 1, nextRoundPairs, MatchStage.KNOCKOUT);
}

/**
 * Dispatches to the right progression logic after `match`'s winner has
 * just been set, based on which stage it belongs to.
 */
async function advanceGroupKnockoutTournament(match: {
  tournamentId: string;
  round: number;
  stage: MatchStage | null;
}) {
  if (match.stage === MatchStage.GROUP) {
    await maybeGenerateKnockoutBracket(match.tournamentId);
  } else if (match.stage === MatchStage.KNOCKOUT) {
    await maybeAdvanceKnockoutRound(match.tournamentId, match.round);
  }
}

/**
 * Deletes a set of Matches and their Games (Games first — a Match can't be
 * deleted while Game rows still reference it via the FK).
 */
async function deleteMatchesWithGames(
  tx: Pick<typeof prisma, "game" | "match">,
  matchIds: string[],
) {
  if (matchIds.length === 0) return;
  await tx.game.deleteMany({ where: { matchId: { in: matchIds } } });
  await tx.match.deleteMany({ where: { id: { in: matchIds } } });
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
    await advanceGroupKnockoutTournament(updatedMatch);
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

  const updatedMatch = await prisma.match.update({
    where: { id: input.matchId },
    data: { winnerId },
    include: matchWithGamesInclude,
  });
  await advanceGroupKnockoutTournament(updatedMatch);

  return updatedMatch;
}

/**
 * Read-only: computes BWF-style standings for a GROUP_KNOCKOUT tournament
 * from its decided GROUP-stage matches so far (knockout-stage results, if
 * any exist yet, are excluded — they're a different competition). Calling
 * this doesn't itself trigger knockout bracket generation; that happens as
 * a side effect of recordGameResult/forfeitMatch once the group stage
 * completes.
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
      where: {
        tournamentId,
        stage: MatchStage.GROUP,
        winnerId: { not: null },
        entrantBId: { not: null },
      },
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

/**
 * Corrects an already-recorded Game's score and recomputes the Match's
 * outcome from all its Games. Unlike matchService's correctMatchResult,
 * this doesn't require the Match to currently be decided — a Game can need
 * fixing while its Match is still in progress; that's a normal correction,
 * not a special case.
 *
 * The correction cascades the same way matchService's does, generalized
 * across the group/knockout boundary: correcting a KNOCKOUT-stage game is
 * blocked once the next knockout round has a decided match, and correcting
 * a GROUP-stage game is blocked once any knockout match has been decided.
 * Otherwise, downstream matches (the next knockout round, or the whole
 * knockout bracket for a GROUP correction) are deleted and regenerated
 * from the corrected outcome via the same advanceGroupKnockoutTournament
 * dispatcher recordGameResult/forfeitMatch already use — a GROUP correction
 * that only changes point ratio (not the winner) still needs this, since
 * bracket seeding depends on point ratio too, not just who won.
 */
export async function correctGameResult(input: {
  matchId: string;
  gameNumber: number;
  userId: string;
  scoreA: number;
  scoreB: number;
}) {
  const match = await loadGroupKnockoutMatch(input.matchId);
  const targetGame = match.games.find((g) => g.gameNumber === input.gameNumber);
  if (!targetGame) {
    throw new GameNotFoundError(input.matchId, input.gameNumber);
  }
  if (!(await canRecordResult(input.userId, match))) {
    throw new ForbiddenError();
  }
  assertValidScore(input.scoreA, input.scoreB);

  let downstreamMatchIds: string[] = [];
  if (match.stage === MatchStage.KNOCKOUT) {
    const nextRound = await prisma.match.findMany({
      where: { tournamentId: match.tournamentId, round: match.round + 1, stage: MatchStage.KNOCKOUT },
    });
    if (nextRound.some((m) => m.winnerId)) {
      throw new CorrectionBlockedError(input.matchId);
    }
    downstreamMatchIds = nextRound.map((m) => m.id);
  } else {
    const knockoutMatches = await prisma.match.findMany({
      where: { tournamentId: match.tournamentId, stage: MatchStage.KNOCKOUT },
    });
    if (knockoutMatches.some((m) => m.winnerId)) {
      throw new CorrectionBlockedError(input.matchId);
    }
    downstreamMatchIds = knockoutMatches.map((m) => m.id);
  }

  const winnerSide = input.scoreA > input.scoreB ? MatchSide.A : MatchSide.B;

  const updatedMatch = await prisma.$transaction(
    async (tx) => {
      await deleteMatchesWithGames(tx, downstreamMatchIds);

      const correctedGame = await tx.game.update({
        where: { id: targetGame.id },
        data: { scoreA: input.scoreA, scoreB: input.scoreB, winnerSide },
      });

      const allGames = match.games.map((g) =>
        g.id === correctedGame.id ? correctedGame : g,
      );
      const aWins = allGames.filter((g) => g.winnerSide === MatchSide.A).length;
      const bWins = allGames.filter((g) => g.winnerSide === MatchSide.B).length;
      const winnerId =
        aWins === 2 ? match.entrantAId : bWins === 2 ? match.entrantBId : null;

      return tx.match.update({
        where: { id: input.matchId },
        data: { winnerId },
        include: matchWithGamesInclude,
      });
    },
    // Mirrors finalizeTournament's/maybeGenerateKnockoutBracket's generous
    // timeout — this can delete and recreate several matches.
    { timeout: 60000 },
  );

  await advanceGroupKnockoutTournament(updatedMatch);

  return updatedMatch;
}
