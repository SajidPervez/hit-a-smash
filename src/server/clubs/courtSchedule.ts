import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { TournamentStatus } from "@/generated/prisma/enums";
import { getMatchTimings, type MatchTiming } from "./courtTimeline";
import { byPlayRank } from "./playOrder";

/**
 * Court schedule. A court is not "occupied by one match": several unfinished
 * matches can be assigned to it and they queue in play order (tournament,
 * then round, then creation order). The first unfinished match in a court's
 * queue is on court now; the rest are next and later. Finishing a match moves
 * the queue along by itself.
 *
 * Only matches of ACTIVE tournaments are scheduled: a cancelled or paused
 * tournament's assignments neither block nor appear in anyone's queue.
 */

export type QueuePlayer = { membershipId: string; name: string };

export type CourtQueueEntry = {
  matchId: string;
  tournamentId: string;
  tournamentTitle: string;
  round: number;
  stage: string | null;
  /**
   * 0 = on court now, 1 = next, 2+ = later, counting only matches whose time
   * hasn't run out. -1 = overdue (see `overdue`).
   */
  position: number;
  /**
   * The match's allotted time has run out and no score is in: it is assumed
   * finished (or running over), the court has moved on, and the score is owed.
   */
  overdue?: boolean;
  sideA: QueuePlayer[];
  sideB: QueuePlayer[];
  /** Team names, when the entrants have been named. */
  teamA?: string | null;
  teamB?: string | null;
};

export type CourtQueue = {
  courtId: string;
  label: string;
  entries: CourtQueueEntry[];
};

export type CourtWarning = {
  kind: "double-booked" | "back-to-back";
  message: string;
  /** Matches the warning is about, so it can be shown next to them. */
  matchIds: string[];
  /** Double-booked only: who is in two places, and on which courts. */
  playerName?: string;
  courts?: string[];
};

const nameOf = (players: QueuePlayer[], teamName?: string | null) => {
  const joined = players.map((p) => p.name).join(" & ");
  return teamName ? `${teamName} (${joined})` : joined;
};
export const describeSides = (entry: CourtQueueEntry) =>
  `${nameOf(entry.sideA, entry.teamA)} vs ${nameOf(entry.sideB, entry.teamB)}`;

/**
 * Warnings about players who would be asked to be in two places or play with
 * no rest, looking only at what is about to be played: the match on court now
 * and the one next, on every court. A player on court now in two matches
 * ("double-booked") is not allowed to happen: assignMatchCourt refuses an
 * assignment that would cause it. Back-to-back is only a warning.
 */
export function findCourtWarnings(queues: CourtQueue[]): CourtWarning[] {
  type Slot = { court: string; entry: CourtQueueEntry };
  const playersOf = (entry: CourtQueueEntry) => [...entry.sideA, ...entry.sideB];

  const now: Slot[] = [];
  const next: Slot[] = [];
  for (const queue of queues) {
    // A match whose time has run out is assumed over: the court has moved on.
    const [first, second] = queue.entries.filter((entry) => !entry.overdue);
    if (first) now.push({ court: queue.label, entry: first });
    if (second) next.push({ court: queue.label, entry: second });
  }

  const warnings: CourtWarning[] = [];

  // On court now in two places at once.
  const nowByPlayer = new Map<string, { name: string; slots: Slot[] }>();
  for (const slot of now) {
    for (const player of playersOf(slot.entry)) {
      const found = nowByPlayer.get(player.membershipId) ?? {
        name: player.name,
        slots: [],
      };
      found.slots.push(slot);
      nowByPlayer.set(player.membershipId, found);
    }
  }
  for (const { name, slots } of nowByPlayer.values()) {
    if (slots.length < 2) continue;
    warnings.push({
      kind: "double-booked",
      message: `${name} is on court now in more than one match (${slots
        .map((s) => s.court)
        .join(" and ")}).`,
      matchIds: slots.map((s) => s.entry.matchId),
      playerName: name,
      courts: slots.map((s) => s.court),
    });
  }

  // Playing now and straight after, with no rest in between.
  for (const [membershipId, { name, slots }] of nowByPlayer) {
    for (const upcoming of next) {
      if (!playersOf(upcoming.entry).some((p) => p.membershipId === membershipId)) {
        continue;
      }
      const playing = slots.find((s) => s.entry.matchId !== upcoming.entry.matchId);
      if (!playing) continue;
      warnings.push({
        kind: "back-to-back",
        message: `${name} plays on ${playing.court} now and is next on ${upcoming.court}, with no rest between.`,
        matchIds: [playing.entry.matchId, upcoming.entry.matchId],
      });
    }
  }

  return warnings;
}

/**
 * Players booked into two matches whose allotted times overlap, on different
 * courts. This catches what the on-court-now check can't: two queues that line
 * up later, and a clash that is already in the past because both matches were
 * set up before nobody noticed. Only matches that can be timed (see
 * courtTimeline.ts) are compared.
 */
export function findTimeClashes(
  queues: CourtQueue[],
  timings: Map<string, MatchTiming>,
): CourtWarning[] {
  type Slot = { court: string; entry: CourtQueueEntry; timing: MatchTiming };
  const slots: Slot[] = [];
  for (const queue of queues) {
    for (const entry of queue.entries) {
      const timing = timings.get(entry.matchId);
      if (timing) slots.push({ court: queue.label, entry, timing });
    }
  }

  const warnings: CourtWarning[] = [];
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i];
      const b = slots[j];
      if (a.court === b.court) continue; // one court plays its matches in turn
      if (!(a.timing.startMs < b.timing.endMs && b.timing.startMs < a.timing.endMs)) continue;
      const inB = new Set([...b.entry.sideA, ...b.entry.sideB].map((p) => p.membershipId));
      for (const player of [...a.entry.sideA, ...a.entry.sideB]) {
        if (!inB.has(player.membershipId)) continue;
        warnings.push({
          kind: "double-booked",
          message: `${player.name} is booked in two matches at the same time (${a.court} and ${b.court}).`,
          matchIds: [a.entry.matchId, b.entry.matchId],
          playerName: player.name,
          courts: [a.court, b.court],
        });
      }
    }
  }
  return warnings;
}

/** The client to read with: the shared one, or a transaction's. */
type ScheduleDb = Pick<Prisma.TransactionClient, "court" | "match">;

/** Every court's queue plus the warnings for what is about to be played. */
export async function getCourtSchedule(
  clubId: string,
  db: ScheduleDb = prisma,
  nowMs: number = Date.now(),
): Promise<{
  queues: CourtQueue[];
  warnings: CourtWarning[];
}> {
  // One after the other: a transaction's client runs one query at a time.
  const courts = await db.court.findMany({
    where: { clubId },
    orderBy: { createdAt: "asc" },
  });
  const found = await db.match.findMany({
      where: {
        tournament: { clubId, status: TournamentStatus.ACTIVE },
        courtId: { not: null },
        winnerId: null,
        entrantBId: { not: null },
      },
      orderBy: [
        { tournament: { createdAt: "asc" } },
        { round: "asc" },
        { id: "asc" },
      ],
      include: {
        tournament: { select: { id: true, title: true } },
        entrantA: { include: { members: { include: { membership: { include: { user: { select: { name: true } } } } } } } },
        entrantB: { include: { members: { include: { membership: { include: { user: { select: { name: true } } } } } } } },
        lineups: {
          include: { membership: { include: { user: { select: { name: true } } } } },
        },
      },
  });

  // Default order, then anything an admin moved goes ahead (see playOrder.ts).
  const matches = byPlayRank(found);

  // Matches whose allotted time has run out are overdue and no longer hold
  // the court: the next one is on now, whether or not the score is in.
  const timings = await getMatchTimings(clubId, nowMs, db);

  type MatchRow = (typeof matches)[number];
  /** Who actually plays for a side: the recorded lineup, else the whole entrant. */
  const sidePlayers = (match: MatchRow, side: "A" | "B"): QueuePlayer[] => {
    const entrantId = side === "A" ? match.entrantAId : match.entrantBId;
    const entrant = side === "A" ? match.entrantA : match.entrantB;
    if (!entrantId || !entrant) return [];
    const fielded = match.lineups.filter((row) => row.entrantId === entrantId);
    return fielded.length > 0
      ? fielded.map((row) => ({
          membershipId: row.membershipId,
          name: row.membership.user.name.trim(),
        }))
      : entrant.members.map((m) => ({
          membershipId: m.membershipId,
          name: m.membership.user.name.trim(),
        }));
  };

  const queues: CourtQueue[] = courts.map((court) => {
    let place = 0;
    return {
      courtId: court.id,
      label: court.label,
      entries: matches
        .filter((match) => match.courtId === court.id)
        .map((match) => {
          const overdue = timings.get(match.id)?.status === "overdue";
          return {
            matchId: match.id,
            tournamentId: match.tournament.id,
            tournamentTitle: match.tournament.title,
            round: match.round,
            stage: match.stage,
            position: overdue ? -1 : place++,
            overdue,
            sideA: sidePlayers(match, "A"),
            sideB: sidePlayers(match, "B"),
            teamA: match.entrantA.name,
            teamB: match.entrantB?.name ?? null,
          };
        }),
    };
  });

  // Clashes by time come first. The on-court-now check still covers matches
  // that can't be timed; where both find the same clash, report it once.
  const clashes = findTimeClashes(queues, timings);
  const seen = new Set(clashes.map((w) => `${w.playerName}|${[...w.matchIds].sort().join(",")}`));
  const warnings = [
    ...clashes,
    ...findCourtWarnings(queues).filter(
      (w) => !(w.kind === "double-booked" && seen.has(`${w.playerName}|${[...w.matchIds].sort().join(",")}`)),
    ),
  ];
  return { queues, warnings };
}

/**
 * Every queued match a member plays in, across all courts, soonest first.
 * Unlike a court's card this is never cut short, so a match deep in a long
 * queue is still findable.
 */
export function findMyMatches(
  queues: CourtQueue[],
  membershipId: string | null,
): { court: string; entry: CourtQueueEntry }[] {
  if (!membershipId) return [];
  return queues
    .flatMap((queue) =>
      queue.entries
        .filter((entry) =>
          [...entry.sideA, ...entry.sideB].some((p) => p.membershipId === membershipId),
        )
        .map((entry) => ({ court: queue.label, entry })),
    )
    .sort((a, b) => a.entry.position - b.entry.position);
}

/** Where a match sits in its court's queue, for labelling match cards. */
export function queuePositions(queues: CourtQueue[]): Map<string, number> {
  const positions = new Map<string, number>();
  for (const queue of queues) {
    for (const entry of queue.entries) positions.set(entry.matchId, entry.position);
  }
  return positions;
}

/** "overdue", "now", "next", or "#3 in line". */
export function queuePositionLabel(position: number): string {
  if (position < 0) return "overdue";
  if (position === 0) return "now";
  if (position === 1) return "next";
  return `#${position + 1} in line`;
}
