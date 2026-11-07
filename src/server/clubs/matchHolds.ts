import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import {
  MembershipRole,
  MembershipStatus,
  TournamentStatus,
} from "@/generated/prisma/enums";
import { getMatchTimings } from "./courtTimeline";
import { byPlayRank } from "./playOrder";

/**
 * One player, one match at a time. A match is *held* while one of its players
 * is busy in another match that has the right of way, and a held match can't
 * have a score started until that other match is decided (a club admin can
 * override, for catching up on paper scores).
 *
 * Nobody marks a match as started: a player enters the score afterwards. So
 * "busy" is judged from what is known, at four levels:
 *   3  underway: a game or live point is already recorded,
 *   2  overdue: its allotted time ran out and the score hasn't been entered,
 *   1  on court now: the first match on a court whose time hasn't run out,
 *   0  none of these.
 * A match is held when a player of it is also in another undecided match at a
 * higher level: score that one first. Two matches both on court now that share
 * a player: the one later in play order is held. A match that is underway is
 * never held, so it can always be finished. Forfeits are not scores and are
 * never held.
 */

export type HoldPlayer = { membershipId: string; name: string };

export type HoldMatchInput = {
  id: string;
  /** Position in the club's play order (tournament, round, creation). */
  playOrder: number;
  courtId: string | null;
  /** A game or live point is recorded and the match isn't decided. */
  underway: boolean;
  /** Its allotted time ran out and no score is in. */
  overdue?: boolean;
  players: HoldPlayer[];
};

export type MatchHold = {
  /** The other match the player is busy in. */
  byMatchId: string;
  playerName: string;
  /** Court of that other match, if it has one. */
  courtLabel: string | null;
  /** True when that match has a game recorded but isn't finished; else it just hasn't been scored. */
  underway: boolean;
};

/** What a held match is waiting for, in a sentence. */
export function describeHold(hold: MatchHold): string {
  const where = hold.courtLabel ? ` (${hold.courtLabel})` : "";
  return hold.underway
    ? `${hold.playerName}'s other match${where} has a game recorded but isn't finished.`
    : `${hold.playerName}'s other match${where} hasn't been scored yet.`;
}

/** The first word of a name, for short hints. */
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/**
 * A few words for a court card: what to do first. The full sentence is for the
 * match's own score entry, where there is room.
 */
export function shortHold(hold: MatchHold): string {
  const who = `${firstName(hold.playerName)}'s ${hold.courtLabel ?? "other"} match`;
  return hold.underway ? `Finish ${who} first` : `Score ${who} first`;
}

export function computeMatchHolds(
  matches: HoldMatchInput[],
  courts: { id: string; label: string }[],
): Map<string, MatchHold> {
  const courtLabel = new Map(courts.map((court) => [court.id, court.label]));

  // The first match on each court whose time hasn't run out is on court now.
  const firstOnCourt = new Map<string, HoldMatchInput>();
  for (const match of matches) {
    if (!match.courtId || match.overdue) continue;
    const first = firstOnCourt.get(match.courtId);
    if (!first || match.playOrder < first.playOrder) firstOnCourt.set(match.courtId, match);
  }
  const onCourtNow = new Set([...firstOnCourt.values()].map((match) => match.id));

  const level = (match: HoldMatchInput) =>
    match.underway ? 3 : match.overdue ? 2 : onCourtNow.has(match.id) ? 1 : 0;

  const byPlayer = new Map<string, HoldMatchInput[]>();
  for (const match of matches) {
    for (const player of match.players) {
      const list = byPlayer.get(player.membershipId) ?? [];
      list.push(match);
      byPlayer.set(player.membershipId, list);
    }
  }

  const holds = new Map<string, MatchHold>();
  for (const match of matches) {
    const mine = level(match);
    if (mine === 3) continue; // already started: always allowed to finish
    let best: { other: HoldMatchInput; player: HoldPlayer } | null = null;
    for (const player of match.players) {
      for (const other of byPlayer.get(player.membershipId) ?? []) {
        if (other.id === match.id) continue;
        const theirs = level(other);
        const hasRightOfWay =
          theirs > mine || (theirs === 1 && mine === 1 && other.playOrder < match.playOrder);
        if (!hasRightOfWay) continue;
        if (
          !best ||
          theirs > level(best.other) ||
          (theirs === level(best.other) && other.playOrder < best.other.playOrder)
        ) {
          best = { other, player };
        }
      }
    }
    if (best) {
      holds.set(match.id, {
        byMatchId: best.other.id,
        playerName: best.player.name,
        courtLabel: best.other.courtId ? (courtLabel.get(best.other.courtId) ?? null) : null,
        underway: level(best.other) === 3,
      });
    }
  }
  return holds;
}

/** The client to read with: the shared one, or a transaction's. */
type HoldDb = Pick<Prisma.TransactionClient, "court" | "match" | "membership">;

const userName = { select: { name: true } } as const;
const memberWithName = { include: { membership: { include: { user: userName } } } } as const;

/** Every held match in the club's active tournaments, by match id. */
export async function getMatchHolds(
  clubId: string,
  db: HoldDb = prisma,
  nowMs: number = Date.now(),
): Promise<Map<string, MatchHold>> {
  const timings = await getMatchTimings(clubId, nowMs, db);
  const courts = await db.court.findMany({
    where: { clubId },
    orderBy: { createdAt: "asc" },
    select: { id: true, label: true },
  });
  const found = await db.match.findMany({
    where: {
      tournament: { clubId, status: TournamentStatus.ACTIVE },
      winnerId: null,
      entrantBId: { not: null },
    },
    orderBy: [{ tournament: { createdAt: "asc" } }, { round: "asc" }, { id: "asc" }],
    include: {
      entrantA: { include: { members: memberWithName } },
      entrantB: { include: { members: memberWithName } },
      lineups: memberWithName,
      games: { select: { id: true } },
      points: { select: { id: true } },
    },
  });

  // Default order, then anything an admin moved goes ahead (see playOrder.ts).
  const matches = byPlayRank(found);

  const inputs: HoldMatchInput[] = matches.map((match, playOrder) => {
    const side = (
      entrantId: string | null,
      members: { membershipId: string; membership: { user: { name: string } } }[],
    ): HoldPlayer[] => {
      if (!entrantId) return [];
      const fielded = match.lineups.filter((row) => row.entrantId === entrantId);
      return (fielded.length > 0 ? fielded : members).map((row) => ({
        membershipId: row.membershipId,
        name: row.membership.user.name.trim(),
      }));
    };
    return {
      id: match.id,
      playOrder,
      courtId: match.courtId,
      underway: match.games.length > 0 || match.points.length > 0,
      overdue: timings.get(match.id)?.status === "overdue",
      players: [
        ...side(match.entrantAId, match.entrantA.members),
        ...side(match.entrantBId, match.entrantB?.members ?? []),
      ],
    };
  });
  return computeMatchHolds(inputs, courts);
}

export class MatchHeldError extends Error {
  constructor(public readonly hold: MatchHold) {
    super(`${describeHold(hold)} Score that match first.`);
    this.name = "MatchHeldError";
  }
}

export class HoldOverrideForbiddenError extends Error {
  constructor() {
    super("Only a club admin can score a match that is waiting on another match");
    this.name = "HoldOverrideForbiddenError";
  }
}

/**
 * Throws MatchHeldError when scoring this match would have a player in two
 * matches at once. A club admin may pass `override`; anyone else passing it is
 * refused, but only when the match really is held.
 */
export async function assertMatchNotHeld(
  db: HoldDb,
  input: { clubId: string; matchId: string; userId: string; override?: boolean },
): Promise<void> {
  const hold = (await getMatchHolds(input.clubId, db)).get(input.matchId);
  if (!hold) return;
  if (!input.override) throw new MatchHeldError(hold);

  const membership = await db.membership.findUnique({
    where: { userId_clubId: { userId: input.userId, clubId: input.clubId } },
  });
  const isAdmin =
    membership?.role === MembershipRole.ADMIN &&
    membership.status === MembershipStatus.ACTIVE;
  if (!isAdmin) throw new HoldOverrideForbiddenError();
}
