import { prisma } from "@/lib/prisma";
import {
  MatchSide,
  TournamentStatus,
  TournamentStructure,
} from "@/generated/prisma/enums";
import { isValidBadmintonScore } from "./scoreValidation";
import { recordMatchResult } from "./matchService";
import { assertMatchNotHeld } from "@/server/clubs/matchHolds";
import {
  canRecordResult,
  matchWithParticipantsInclude,
} from "./matchService";

export class MatchNotFoundError extends Error {
  constructor(matchId: string) {
    super(`No match found with id: ${matchId}`);
    this.name = "MatchNotFoundError";
  }
}

export class ForbiddenError extends Error {
  constructor() {
    super("Only a player in this match or a club admin can score it live");
    this.name = "ForbiddenError";
  }
}

export class NoOpponentError extends Error {
  constructor(matchId: string) {
    super(`Match ${matchId} is a bye and can't be live-scored`);
    this.name = "NoOpponentError";
  }
}

export class AlreadyDecidedError extends Error {
  constructor(matchId: string) {
    super(`Match ${matchId} is already decided — live scoring is closed`);
    this.name = "AlreadyDecidedError";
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
      `Match ${matchId} belongs to a GROUP_KNOCKOUT tournament — live point-by-point scoring isn't available for it`,
    );
    this.name = "NotSingleEliminationMatchError";
  }
}

function entrantLabel(entrant: {
  members: { membership: { user: { name: string } } }[];
} | null) {
  if (!entrant) return "Bye";
  return entrant.members.map((m) => m.membership.user.name).join(" & ");
}

async function loadMatchForLiveScoring(matchId: string) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: {
      ...matchWithParticipantsInclude,
      entrantA: {
        include: { members: { include: { membership: { include: { user: true } } } } },
      },
      entrantB: {
        include: { members: { include: { membership: { include: { user: true } } } } },
      },
      points: { orderBy: { sequence: "asc" } },
    },
  });
  if (!match) throw new MatchNotFoundError(matchId);
  return match;
}

export async function getLiveMatch(matchId: string) {
  const match = await loadMatchForLiveScoring(matchId);
  const lastPoint = match.points[match.points.length - 1];

  return {
    matchId: match.id,
    entrantAName: entrantLabel(match.entrantA),
    entrantBName: entrantLabel(match.entrantB),
    scoreA: match.winnerId ? match.scoreA! : lastPoint?.scoreA ?? 0,
    scoreB: match.winnerId ? match.scoreB! : lastPoint?.scoreB ?? 0,
    locked: match.winnerId !== null,
    winnerName:
      match.winnerId === match.entrantAId
        ? entrantLabel(match.entrantA)
        : match.winnerId === match.entrantBId
          ? entrantLabel(match.entrantB)
          : null,
    hasOpponent: match.entrantBId !== null,
    points: match.points.map((p) => ({
      id: p.id,
      sequence: p.sequence,
      scoredBy: p.scoredBy,
      scoreA: p.scoreA,
      scoreB: p.scoreB,
      scoringEntrantName: p.scoredBy === MatchSide.A ? entrantLabel(match.entrantA) : entrantLabel(match.entrantB),
      createdAt: p.createdAt,
    })),
  };
}

export async function awardPoint(input: {
  matchId: string;
  userId: string;
  side: "A" | "B";
}) {
  const match = await loadMatchForLiveScoring(input.matchId);

  if (match.tournament.structure !== TournamentStructure.SINGLE_ELIMINATION) {
    throw new NotSingleEliminationMatchError(input.matchId);
  }
  if (
    match.tournament.status === TournamentStatus.CANCELLED ||
    match.tournament.status === TournamentStatus.PAUSED
  ) {
    throw new TournamentNotActiveError(match.tournamentId);
  }
  if (!match.entrantBId) {
    throw new NoOpponentError(input.matchId);
  }
  if (match.winnerId) {
    throw new AlreadyDecidedError(input.matchId);
  }
  if (!(await canRecordResult(input.userId, match))) {
    throw new ForbiddenError();
  }
  // Starting a match while a player is still in another one isn't allowed.
  // (A match with points already on it has started, so it is never held.)
  await assertMatchNotHeld(prisma, {
    clubId: match.tournament.clubId,
    matchId: input.matchId,
    userId: input.userId,
  });

  const lastPoint = match.points[match.points.length - 1];
  const scoreA = (lastPoint?.scoreA ?? 0) + (input.side === "A" ? 1 : 0);
  const scoreB = (lastPoint?.scoreB ?? 0) + (input.side === "B" ? 1 : 0);

  await prisma.matchPoint.create({
    data: {
      matchId: input.matchId,
      sequence: (lastPoint?.sequence ?? 0) + 1,
      scoredBy: input.side === "A" ? MatchSide.A : MatchSide.B,
      scoreA,
      scoreB,
    },
  });

  const winnerScore = Math.max(scoreA, scoreB);
  const loserScore = Math.min(scoreA, scoreB);
  if (isValidBadmintonScore(winnerScore, loserScore)) {
    await recordMatchResult({
      matchId: input.matchId,
      userId: input.userId,
      scoreA,
      scoreB,
    });
  }

  return getLiveMatch(input.matchId);
}
