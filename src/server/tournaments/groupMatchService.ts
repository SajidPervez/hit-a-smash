import { prisma } from "@/lib/prisma";
import {
  MatchSide,
  MatchStage,
  TournamentStatus,
  TournamentStructure,
} from "@/generated/prisma/enums";
import { isValidBadmintonScore } from "./scoreValidation";
import { gamesToWinFor } from "./matchFormat";
import { canRecordResult, matchWithParticipantsInclude } from "./matchService";
import { assertMatchNotHeld } from "@/server/clubs/matchHolds";
import { createRoundMatches } from "./tournamentService";
import {
  scheduleMatchResultNotice,
  scheduleRoundGeneratedNotice,
} from "./matchNotifications";
import { computeGroupStandings, type GroupMatchResult } from "./groupStandings";
import { seedKnockoutBracket } from "./knockoutSeeding";
import { computeOverallStandings } from "./overallStandings";
import {
  isUniqueConstraintConflict,
  RetryableTransactionConflictError,
  runSerializableTransaction,
} from "@/server/db/serializableTransaction";
import {
  upsertMatchCompletedActivity,
  upsertKnockoutStartedActivity,
  upsertTournamentCompletedActivity,
  deleteMatchActivity,
} from "@/server/activity/activityService";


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
    super(`Tournament ${tournamentId} is paused or cancelled and its matches are frozen`);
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

async function loadGroupKnockoutMatch(
  matchId: string,
  db: Pick<typeof prisma, "match"> = prisma,
) {
  const match = await db.match.findUnique({
    where: { id: matchId },
    include: matchWithGamesInclude,
  });
  if (!match) {
    throw new MatchNotFoundError(matchId);
  }
  if (match.tournament.structure !== TournamentStructure.GROUP_KNOCKOUT) {
    throw new NotGroupKnockoutMatchError(matchId);
  }
  if (
    match.tournament.status === TournamentStatus.CANCELLED ||
    match.tournament.status === TournamentStatus.PAUSED
  ) {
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
async function maybeGenerateKnockoutBracket(
  db: Pick<
    typeof prisma,
    "match" | "tournament" | "entrant" | "game" | "activityEvent" | "matchLineup"
  >,
  tournamentId: string,
): Promise<string[]> {
  const groupMatches = await db.match.findMany({
    where: { tournamentId, stage: MatchStage.GROUP },
  });
  if (groupMatches.length === 0 || groupMatches.some((match) => !match.winnerId)) {
    return [];
  }

  const targetBracketMatches = await db.match.count({
    where: { tournamentId, stage: MatchStage.KNOCKOUT },
  });
  if (targetBracketMatches > 0) return [];

  const { standings } = await getGroupStandings(tournamentId, db);
  const tournament = await db.tournament.findUniqueOrThrow({
    where: { id: tournamentId },
  });
  const rankedEntrantIds = standings
    .slice(0, tournament.knockoutCutoff!)
    .map((standing) => standing.entrantId);
  const pairs = seedKnockoutBracket(rankedEntrantIds);

  const created = await createRoundMatches(
    db,
    tournamentId,
    1,
    pairs,
    MatchStage.KNOCKOUT,
  );
  await upsertKnockoutStartedActivity(db, tournamentId, rankedEntrantIds.length);
  return created;
}

/**
 * Called after a KNOCKOUT-stage match is decided. If every KNOCKOUT-stage
 * match in `round` now has a winner, either marks the tournament COMPLETED
 * (the Final just finished) or generates the next round pairing the
 * winners.
 */
async function maybeAdvanceKnockoutRound(
  db: Pick<
    typeof prisma,
    "match" | "tournament" | "entrant" | "game" | "activityEvent" | "matchLineup"
  >,
  tournamentId: string,
  round: number,
): Promise<string[]> {
  const roundMatches = await db.match.findMany({
    where: { tournamentId, round, stage: MatchStage.KNOCKOUT },
    orderBy: { id: "asc" },
  });
  if (roundMatches.some((match) => !match.winnerId)) return [];

  const winners = roundMatches.map((match) => match.winnerId!);

  if (winners.length === 1) {
    await db.tournament.updateMany({
      where: {
        id: tournamentId,
        status: { notIn: [TournamentStatus.COMPLETED, TournamentStatus.CANCELLED] },
      },
      data: { status: TournamentStatus.COMPLETED },
    });
    await upsertTournamentCompletedActivity(db, tournamentId, roundMatches[0].id);
    return [];
  }

  const targetRoundMatches = await db.match.count({
    where: {
      tournamentId,
      round: round + 1,
      stage: MatchStage.KNOCKOUT,
    },
  });
  if (targetRoundMatches > 0) return [];

  const nextRoundPairs: Array<[string, string | null]> = [];
  for (let i = 0; i < winners.length / 2; i++) {
    nextRoundPairs.push([winners[2 * i], winners[2 * i + 1]]);
  }

  return createRoundMatches(
    db,
    tournamentId,
    round + 1,
    nextRoundPairs,
    MatchStage.KNOCKOUT,
  );
}

/**
 * Dispatches to the right progression logic after `match`'s winner has
 * just been set, based on which stage it belongs to.
 */
async function advanceGroupKnockoutTournament(
  db: Pick<
    typeof prisma,
    "match" | "tournament" | "entrant" | "game" | "activityEvent" | "matchLineup"
  >,
  match: { tournamentId: string; round: number; stage: MatchStage | null },
): Promise<string[]> {
  if (match.stage === MatchStage.GROUP) {
    return maybeGenerateKnockoutBracket(db, match.tournamentId);
  }
  if (match.stage === MatchStage.KNOCKOUT) {
    return maybeAdvanceKnockoutRound(db, match.tournamentId, match.round);
  }
  return [];
}

/**
 * Deletes a set of Matches and their Games (Games first — a Match can't be
 * deleted while Game rows still reference it via the FK).
 */
async function deleteMatchesWithGames(
  tx: Pick<typeof prisma, "game" | "match" | "matchLineup" | "matchSubstitution">,
  matchIds: string[],
) {
  if (matchIds.length === 0) return;
  await tx.game.deleteMany({ where: { matchId: { in: matchIds } } });
  await tx.matchLineup.deleteMany({ where: { matchId: { in: matchIds } } });
  await tx.matchSubstitution.deleteMany({ where: { matchId: { in: matchIds } } });
  await tx.match.deleteMany({ where: { id: { in: matchIds } } });
}

/**
 * Records the final score of the next game in a group-stage or knockout
 * Match (direct score entry only, no live point-by-point scoring in this
 * phase). Sets Match.winnerId once either side reaches the games needed:
 * 2 for a best-of-3 stage, 1 otherwise (single game decides). The group and
 * knockout stages can differ, see matchFormat.ts.
 */
export async function recordGameResult(input: {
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
  const result = await runSerializableTransaction(
    async (tx) => {
      generatedMatchIds = [];
      const match = await loadGroupKnockoutMatch(input.matchId, tx);
      if (match.winnerId) {
        throw new AlreadyDecidedError(input.matchId);
      }
      if (!match.entrantBId) {
        throw new NoOpponentError(input.matchId);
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

      const winnerSide =
        input.scoreA > input.scoreB ? MatchSide.A : MatchSide.B;
      const gameNumber = match.games.length + 1;
      let game;
      try {
        game = await tx.game.create({
          data: {
            matchId: input.matchId,
            gameNumber,
            scoreA: input.scoreA,
            scoreB: input.scoreB,
            winnerSide,
          },
        });
      } catch (error) {
        if (isUniqueConstraintConflict(error)) {
          throw new RetryableTransactionConflictError();
        }
        throw error;
      }

      const allGames = [...match.games, game];
      const aWins = allGames.filter(
        (record) => record.winnerSide === MatchSide.A,
      ).length;
      const bWins = allGames.filter(
        (record) => record.winnerSide === MatchSide.B,
      ).length;
      const gamesToWin = gamesToWinFor(match.tournament, match.stage);

      if (aWins < gamesToWin && bWins < gamesToWin) {
        return { match, game };
      }

      const winnerId =
        aWins >= gamesToWin ? match.entrantAId : match.entrantBId;
      const updatedCount = await tx.match.updateMany({
        where: { id: input.matchId, winnerId: null },
        data: { winnerId, resultRecordedAt: new Date() },
      });
      if (updatedCount.count === 0) {
        const currentMatch = await tx.match.findUnique({
          where: { id: input.matchId },
        });
        if (currentMatch?.winnerId) {
          throw new AlreadyDecidedError(input.matchId);
        }
        throw new MatchNotFoundError(input.matchId);
      }

      const updatedMatch = await tx.match.findUniqueOrThrow({
        where: { id: input.matchId },
        include: matchWithGamesInclude,
      });
      generatedMatchIds = await advanceGroupKnockoutTournament(tx, updatedMatch);
      await upsertMatchCompletedActivity(tx, updatedMatch);
      return { match: updatedMatch, game };
    },
    { timeout: 60000 },
  );

  // Only a game that decided the match is a result worth an email.
  if (result.match.winnerId) {
    await scheduleMatchResultNotice(input.matchId, "recorded");
    await scheduleRoundGeneratedNotice(generatedMatchIds);
  }
  return result;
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
  let generatedMatchIds: string[] = [];
  const forfeited = await runSerializableTransaction(
    async (tx) => {
      generatedMatchIds = [];
      const match = await loadGroupKnockoutMatch(input.matchId, tx);
      if (match.winnerId) {
        throw new AlreadyDecidedError(input.matchId);
      }
      if (!match.entrantBId) {
        throw new NoOpponentError(input.matchId);
      }
      if (!(await canRecordResult(input.userId, match, tx))) {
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
      const updatedCount = await tx.match.updateMany({
        where: { id: input.matchId, winnerId: null },
        data: { winnerId, resultRecordedAt: new Date() },
      });
      if (updatedCount.count === 0) {
        const currentMatch = await tx.match.findUnique({
          where: { id: input.matchId },
        });
        if (currentMatch?.winnerId) {
          throw new AlreadyDecidedError(input.matchId);
        }
        throw new MatchNotFoundError(input.matchId);
      }

      const updatedMatch = await tx.match.findUniqueOrThrow({
        where: { id: input.matchId },
        include: matchWithGamesInclude,
      });
      generatedMatchIds = await advanceGroupKnockoutTournament(tx, updatedMatch);
      await upsertMatchCompletedActivity(tx, updatedMatch);
      return updatedMatch;
    },
    { timeout: 60000 },
  );

  await scheduleMatchResultNotice(
    input.matchId,
    "forfeit",
    input.forfeitingEntrantId,
  );
  await scheduleRoundGeneratedNotice(generatedMatchIds);
  return forfeited;
}

/**
 * Read-only: computes BWF-style standings for a GROUP_KNOCKOUT tournament
 * from its decided GROUP-stage matches so far.
 */
export async function getGroupStandings(
  tournamentId: string,
  db: Pick<typeof prisma, "tournament" | "entrant" | "match"> = prisma,
) {
  const tournament = await db.tournament.findUnique({
    where: { id: tournamentId },
  });
  if (!tournament) {
    throw new TournamentNotFoundError(tournamentId);
  }
  if (tournament.structure !== TournamentStructure.GROUP_KNOCKOUT) {
    throw new NotGroupKnockoutTournamentError(tournamentId);
  }

  const [entrants, decidedMatches] = await Promise.all([
    db.entrant.findMany({ where: { tournamentId } }),
    db.match.findMany({
      where: {
        tournamentId,
        stage: MatchStage.GROUP,
        winnerId: { not: null },
        entrantBId: { not: null },
      },
      include: { games: { orderBy: { gameNumber: "asc" } } },
    }),
  ]);

  const results: GroupMatchResult[] = decidedMatches.map((match) => ({
    entrantAId: match.entrantAId,
    entrantBId: match.entrantBId!,
    winnerId: match.winnerId!,
    games: match.games.map((game) => ({
      scoreA: game.scoreA,
      scoreB: game.scoreB,
    })),
  }));

  return computeGroupStandings({
    tournamentId,
    entrantIds: entrants.map((entrant) => entrant.id),
    results,
  });
}

/**
 * Read-only: the single standings table for a GROUP_KNOCKOUT tournament —
 * group standings, plus how far each entrant got in the knockout once the
 * bracket exists. See computeOverallStandings.
 */
export async function getOverallStandings(
  tournamentId: string,
  db: Pick<typeof prisma, "tournament" | "entrant" | "match"> = prisma,
) {
  const [{ standings }, knockoutMatches] = await Promise.all([
    getGroupStandings(tournamentId, db),
    db.match.findMany({
      where: { tournamentId, stage: MatchStage.KNOCKOUT },
      include: { games: { orderBy: { gameNumber: "asc" } } },
    }),
  ]);

  return computeOverallStandings({
    groupStandings: standings,
    knockoutMatches: knockoutMatches.map((match) => ({
      round: match.round,
      entrantAId: match.entrantAId,
      entrantBId: match.entrantBId,
      winnerId: match.winnerId,
      games: match.games.map((game) => ({ scoreA: game.scoreA, scoreB: game.scoreB })),
    })),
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
  assertValidScore(input.scoreA, input.scoreB);

  let generatedMatchIds: string[] = [];
  const corrected = await runSerializableTransaction(
    async (tx) => {
      generatedMatchIds = [];
      const match = await loadGroupKnockoutMatch(input.matchId, tx);
      const targetGame = match.games.find(
        (game) => game.gameNumber === input.gameNumber,
      );
      if (!targetGame) {
        throw new GameNotFoundError(input.matchId, input.gameNumber);
      }
      if (!(await canRecordResult(input.userId, match, tx))) {
        throw new ForbiddenError();
      }

      let downstreamMatchIds: string[] = [];
      if (match.stage === MatchStage.KNOCKOUT) {
        const nextRound = await tx.match.findMany({
          where: {
            tournamentId: match.tournamentId,
            round: match.round + 1,
            stage: MatchStage.KNOCKOUT,
          },
        });
        if (nextRound.some((nextMatch) => nextMatch.winnerId)) {
          throw new CorrectionBlockedError(input.matchId);
        }
        downstreamMatchIds = nextRound.map((nextMatch) => nextMatch.id);
      } else {
        const knockoutMatches = await tx.match.findMany({
          where: { tournamentId: match.tournamentId, stage: MatchStage.KNOCKOUT },
        });
        if (knockoutMatches.some((knockoutMatch) => knockoutMatch.winnerId)) {
          throw new CorrectionBlockedError(input.matchId);
        }
        downstreamMatchIds = knockoutMatches.map(
          (knockoutMatch) => knockoutMatch.id,
        );
      }

      const winnerSide =
        input.scoreA > input.scoreB ? MatchSide.A : MatchSide.B;
      await deleteMatchesWithGames(tx, downstreamMatchIds);

      const correctedGame = await tx.game.update({
        where: { id: targetGame.id },
        data: { scoreA: input.scoreA, scoreB: input.scoreB, winnerSide },
      });

      const allGames = match.games.map((game) =>
        game.id === correctedGame.id ? correctedGame : game,
      );
      const aWins = allGames.filter(
        (game) => game.winnerSide === MatchSide.A,
      ).length;
      const bWins = allGames.filter(
        (game) => game.winnerSide === MatchSide.B,
      ).length;
      const gamesToWin = gamesToWinFor(match.tournament, match.stage);
      const winnerId =
        aWins >= gamesToWin
          ? match.entrantAId
          : bWins >= gamesToWin
            ? match.entrantBId
            : null;

      const updatedMatch = await tx.match.update({
        where: { id: input.matchId },
        data: { winnerId },
        include: matchWithGamesInclude,
      });
      generatedMatchIds = await advanceGroupKnockoutTournament(tx, updatedMatch);
      if (updatedMatch.winnerId) {
        // Corrections update the existing feed card instead of creating one.
        await upsertMatchCompletedActivity(tx, updatedMatch);
      } else {
        // The correction reopened the match — withdraw its feed card.
        await deleteMatchActivity(tx, input.matchId);
      }
      return updatedMatch;
    },
    { timeout: 60000 },
  );

  // A correction that reopened the match has no result to announce.
  if (corrected.winnerId) {
    await scheduleMatchResultNotice(input.matchId, "corrected");
    await scheduleRoundGeneratedNotice(generatedMatchIds);
  }
  return corrected;
}
