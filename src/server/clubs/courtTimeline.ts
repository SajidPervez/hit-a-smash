import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { TournamentStatus } from "@/generated/prisma/enums";
import { zonedWallTimeToEpochMs } from "@/lib/zonedTime";

/**
 * When each match on a court was meant to be played, and whether that time has
 * run out. Nobody marks a match as started or finished: a player enters the
 * score afterwards, if and when they get round to it. So the court does not
 * wait for scores. Each match is given the court for its tournament's
 * minutes-per-match, one after another from the start of the session:
 *
 *  - a match starts when the one before it ended, but not before the session
 *    began, nor before it was put on the court;
 *  - an unscored match ends at the end of its allotted time ("assumed
 *    finished, or running over"): once that has passed it is **overdue** and
 *    the next match is on court, whether or not the score is in;
 *  - a scored match ends when its score was entered if that was before its
 *    allotted time ran out (an early finish pulls the next one forward), and
 *    at the end of its allotted time otherwise (a late score entry doesn't push
 *    anything back).
 *
 * Only matches whose tournament has minutes per match and a session under way
 * right now are timed. Others are left alone and behave as before.
 */

export type TimingMatch = {
  id: string;
  courtId: string;
  /** Position in the club's play order (tournament, round, creation). */
  playOrder: number;
  decided: boolean;
  recordedAtMs: number | null;
  assignedAtMs: number | null;
  /** Start of the session this match's tournament has under way now; null = not timed. */
  windowStartMs: number | null;
  /** Its allotted time. */
  slotMs: number;
};

export type MatchTiming = {
  startMs: number;
  endMs: number;
  /** done: scored. overdue: allotted time over, no score. running: on court. upcoming: later. */
  status: "done" | "overdue" | "running" | "upcoming";
};

export function computeMatchTimings(
  matches: TimingMatch[],
  nowMs: number,
): Map<string, MatchTiming> {
  const timings = new Map<string, MatchTiming>();

  const byCourt = new Map<string, TimingMatch[]>();
  for (const match of matches) {
    const list = byCourt.get(match.courtId) ?? [];
    list.push(match);
    byCourt.set(match.courtId, list);
  }

  for (const queue of byCourt.values()) {
    queue.sort((a, b) => a.playOrder - b.playOrder);
    let cursor = Number.NEGATIVE_INFINITY;
    for (const match of queue) {
      if (match.windowStartMs === null || !(match.slotMs > 0)) continue;

      if (match.decided) {
        // Scored before this session began: nothing to do with this one.
        if (match.recordedAtMs === null || match.recordedAtMs < match.windowStartMs) continue;
        const startMs = Math.max(cursor, match.windowStartMs);
        const endMs = Math.max(startMs, Math.min(match.recordedAtMs, startMs + match.slotMs));
        timings.set(match.id, { startMs, endMs, status: "done" });
        cursor = endMs;
        continue;
      }

      const startMs = Math.max(cursor, match.windowStartMs, match.assignedAtMs ?? Number.NEGATIVE_INFINITY);
      const endMs = startMs + match.slotMs;
      timings.set(match.id, {
        startMs,
        endMs,
        status: nowMs >= endMs ? "overdue" : nowMs >= startMs ? "running" : "upcoming",
      });
      cursor = endMs;
    }
  }
  return timings;
}

/** The client to read with: the shared one, or a transaction's. */
type TimingDb = Pick<Prisma.TransactionClient, "match">;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Timings for every court-assigned match in the club's active tournaments. */
export async function getMatchTimings(
  clubId: string,
  nowMs: number = Date.now(),
  db: TimingDb = prisma,
): Promise<Map<string, MatchTiming>> {
  const matches = await db.match.findMany({
    where: {
      tournament: { clubId, status: TournamentStatus.ACTIVE },
      courtId: { not: null },
      entrantBId: { not: null },
      OR: [
        { winnerId: null },
        { resultRecordedAt: { gte: new Date(nowMs - DAY_MS) } },
      ],
    },
    orderBy: [{ tournament: { createdAt: "asc" } }, { round: "asc" }, { id: "asc" }],
    select: {
      id: true,
      courtId: true,
      winnerId: true,
      resultRecordedAt: true,
      courtAssignedAt: true,
      tournament: {
        select: {
          id: true,
          matchMinutes: true,
          timeZone: true,
          sessions: { select: { date: true, startTime: true, endTime: true } },
        },
      },
    },
  });

  // Each tournament's session under way right now, if any.
  const windowStart = new Map<string, number | null>();
  const windowOf = (tournament: (typeof matches)[number]["tournament"]) => {
    if (windowStart.has(tournament.id)) return windowStart.get(tournament.id)!;
    const zone = tournament.timeZone ?? "UTC";
    let start: number | null = null;
    if (tournament.matchMinutes) {
      for (const session of tournament.sessions) {
        const from = zonedWallTimeToEpochMs(session.date, session.startTime, zone);
        const to = zonedWallTimeToEpochMs(session.date, session.endTime, zone);
        if (from <= nowMs && nowMs < to) start = from;
      }
    }
    windowStart.set(tournament.id, start);
    return start;
  };

  return computeMatchTimings(
    matches.map((match, playOrder) => ({
      id: match.id,
      courtId: match.courtId!,
      playOrder,
      decided: match.winnerId !== null,
      recordedAtMs: match.resultRecordedAt?.getTime() ?? null,
      assignedAtMs: match.courtAssignedAt?.getTime() ?? null,
      windowStartMs: windowOf(match.tournament),
      slotMs: (match.tournament.matchMinutes ?? 0) * 60_000,
    })),
    nowMs,
  );
}
