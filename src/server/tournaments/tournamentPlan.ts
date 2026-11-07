import { prisma } from "@/lib/prisma";
import { nextMatchingDate, parseWeekdays } from "@/lib/weekdays";
import { getMatchTimings } from "@/server/clubs/courtTimeline";
import {
  formatInZone,
  zonedDateString,
  zonedWallTimeToEpochMs,
} from "@/lib/zonedTime";
import {
  planSchedule,
  type PlanItem,
  type PlanSession,
} from "./matchPlanner";

/**
 * The time plan for a tournament's remaining matches: sessions the admin made
 * available, laid over the club's courts. Always computed from the current
 * state (what is decided, what is underway, what time it is), never stored,
 * so it re-flows as scores come in.
 *
 * Matches that don't exist yet (later rounds, a knockout bracket) are
 * projected from the bracket's shape, so the finish estimate covers the whole
 * tournament and not just what is drawn today.
 *
 * Limits worth knowing: the plan assumes this tournament may use every court
 * the club has (other tournaments' queues are not considered), and courts
 * advance in lockstep slots, so per-court drift is ignored.
 */

export type PlanTournament = {
  structure: "SINGLE_ELIMINATION" | "GROUP_KNOCKOUT";
  knockoutCutoff: number | null;
  matchMinutes: number | null;
  timeZone: string | null;
  /** Weekdays (0 = Sunday) extra sessions fall on; null = every day. */
  repeatWeekdays: number[] | null;
};
export type PlanSessionRow = {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
};
export type PlanCourt = { id: string; label: string };
export type PlanMatchRow = {
  id: string;
  round: number;
  stage: "GROUP" | "KNOCKOUT" | null;
  courtId: string | null;
  decided: boolean;
  /** No opponent (bye). Never played, never planned. */
  bye: boolean;
  /** Games or live points already recorded: the match is underway. */
  underway: boolean;
  /** Who plays: the lineup if one is set, else the whole entrant. */
  playerIds: string[];
  /** An admin's place in the club's play order, if they moved this match. */
  playRank?: number | null;
  /**
   * Where the match is on its court's timeline (see courtTimeline.ts), if it
   * is timed. "overdue": its allotted time ran out, so it is assumed finished
   * and left out of the plan. "running": its time is under way, so it holds
   * its court until it ends.
   */
  timing?: "done" | "overdue" | "running" | "upcoming";
};

export type PlannedMatch = {
  startMs: number;
  endMs: number;
  courtId: string;
  courtLabel: string;
  /** Not pinned by an admin: the planner's suggestion only. */
  suggestedCourt: boolean;
  restWarning: boolean;
};

/** One session's room and what the plan puts in it. */
export type PlanSessionSummary = {
  startMs: number;
  endMs: number;
  /** Beyond the sessions the admin set up: the plan adds it to fit everything. */
  projected: boolean;
  /** Match slots still available across all courts (from now, if under way). */
  slotsLeft: number;
  /** Matches the plan puts here, including rounds not drawn yet. */
  planned: number;
};

export type TournamentPlan =
  | { status: "unplanned" }
  | { status: "no-courts"; timeZone: string; matchMinutes: number }
  | {
      status: "planned";
      timeZone: string;
      matchMinutes: number;
      /** The moment this plan was made for; times are shown relative to it. */
      nowMs: number;
      /** Matches still to play, drawn or projected. */
      remainingMatches: number;
      /** How many of them fit in the sessions the admin configured. */
      placedInConfigured: number;
      sessionsNeeded: number;
      daysNeeded: number;
      /** Sessions beyond the configured ones the rest would need. */
      extraSessions: number;
      /** Weekdays those extra sessions are projected on; null = every day. */
      repeatWeekdays: number[] | null;
      endsAtMs: number | null;
      /** Planned slot of each drawn, undecided match. */
      byMatchId: Record<string, PlannedMatch>;
      /** Drawn matches placed straight after one of their players' matches. */
      restWarningMatchIds: string[];
      /** Each session still ahead, in time order. */
      sessions: PlanSessionSummary[];
    };

/**
 * Dates of the sessions projected after the last real one: the nth call gives
 * the nth date on an allowed weekday after `lastDate`. Calls normally arrive
 * in increasing order, so it walks forward from where it stopped.
 */
function sessionDateProjector(lastDate: string, weekdays: number[] | null) {
  let count = 0;
  let date = lastDate;
  return (nth: number) => {
    if (nth < count) {
      count = 0;
      date = lastDate;
    }
    while (count < nth) {
      date = nextMatchingDate(date, weekdays);
      count++;
    }
    return date;
  };
}

/**
 * Real (non-bye) matches in each round after one that had `lastRoundPairings`
 * pairings. Winners pair off in order and an odd one out gets a bye.
 */
function laterRoundMatchCounts(lastRoundPairings: number): number[] {
  const counts: number[] = [];
  for (let winners = lastRoundPairings; winners > 1; winners = Math.ceil(winners / 2)) {
    counts.push(Math.floor(winners / 2));
  }
  return counts;
}

function buildItems(
  tournament: PlanTournament,
  matches: PlanMatchRow[],
): PlanItem[] {
  const groupKnockout = tournament.structure === "GROUP_KNOCKOUT";
  // Phases run one after another: the whole group stage is phase 0, then each
  // knockout round; a plain bracket's round r is phase r - 1.
  const phaseOf = (match: { round: number; stage: PlanMatchRow["stage"] }) => {
    if (!groupKnockout) return match.round - 1;
    return match.stage === "KNOCKOUT" ? match.round : 0;
  };

  const items: PlanItem[] = matches
    // An overdue match is assumed finished: its score is owed, but the court
    // and everything after it carry on as if it were done.
    .filter((match) => !match.decided && !match.bye && match.timing !== "overdue")
    .sort((a, b) => a.round - b.round || (a.id < b.id ? -1 : 1))
    .map((match, order) => ({
      id: match.id,
      phase: phaseOf(match),
      round: match.round,
      order,
      rank: match.playRank ?? null,
      playerIds: match.playerIds,
      pinnedCourtId: match.courtId,
      inProgress: match.underway || match.timing === "running",
      projected: false,
    }));

  const project = (firstRound: number, counts: number[]) => {
    counts.forEach((count, at) => {
      const round = firstRound + at;
      for (let n = 0; n < count; n++) {
        items.push({
          id: `projected:${round}:${n}`,
          phase: groupKnockout ? round : round - 1,
          round,
          order: 1_000_000 + n,
          playerIds: [],
          pinnedCourtId: null,
          inProgress: false,
          projected: true,
        });
      }
    });
  };

  if (!groupKnockout) {
    const rounds = matches.map((match) => match.round);
    if (rounds.length > 0) {
      const last = Math.max(...rounds);
      const pairings = matches.filter((match) => match.round === last).length;
      project(last + 1, laterRoundMatchCounts(pairings));
    }
    return items;
  }

  const knockoutRounds = matches
    .filter((match) => match.stage === "KNOCKOUT")
    .map((match) => match.round);
  if (knockoutRounds.length > 0) {
    const last = Math.max(...knockoutRounds);
    const pairings = matches.filter(
      (match) => match.stage === "KNOCKOUT" && match.round === last,
    ).length;
    project(last + 1, laterRoundMatchCounts(pairings));
  } else if (tournament.knockoutCutoff && tournament.knockoutCutoff >= 2) {
    // The bracket is drawn when the group stage ends: K entrants, K/2 matches.
    const firstRound = tournament.knockoutCutoff / 2;
    project(1, [firstRound, ...laterRoundMatchCounts(firstRound)]);
  }
  return items;
}

export function computeTournamentPlan(input: {
  tournament: PlanTournament;
  sessions: PlanSessionRow[];
  courts: PlanCourt[];
  matches: PlanMatchRow[];
  nowMs: number;
}): TournamentPlan {
  const { tournament, sessions, courts, matches, nowMs } = input;
  if (!tournament.matchMinutes || sessions.length === 0) {
    return { status: "unplanned" };
  }
  const timeZone = tournament.timeZone ?? "UTC";
  const matchMinutes = tournament.matchMinutes;
  if (courts.length === 0) return { status: "no-courts", timeZone, matchMinutes };

  const ordered = [...sessions].sort(
    (a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime),
  );
  const planSessions: PlanSession[] = ordered.map((session) => ({
    id: session.id,
    startMs: zonedWallTimeToEpochMs(session.date, session.startTime, timeZone),
    endMs: zonedWallTimeToEpochMs(session.date, session.endTime, timeZone),
  }));
  const last = ordered[ordered.length - 1];

  const projectDate = sessionDateProjector(last.date, tournament.repeatWeekdays);
  const items = buildItems(tournament, matches);
  const result = planSchedule({
    nowMs,
    sessions: planSessions,
    matchMinutes,
    courtIds: courts.map((court) => court.id),
    items,
    // Extra sessions repeat the last one's hours on the allowed weekdays,
    // keeping the same wall-clock times across DST changes.
    projectSession: (_base, nth) => {
      const date = projectDate(nth);
      return {
        startMs: zonedWallTimeToEpochMs(date, last.startTime, timeZone),
        endMs: zonedWallTimeToEpochMs(date, last.endTime, timeZone),
      };
    },
    dayKey: (ms) => zonedDateString(ms, timeZone),
  });

  const courtLabel = new Map(courts.map((court) => [court.id, court.label]));
  const byMatchId: Record<string, PlannedMatch> = {};
  const restWarningMatchIds: string[] = [];
  for (const placement of result.placements) {
    if (placement.projected) continue;
    byMatchId[placement.itemId] = {
      startMs: placement.startMs,
      endMs: placement.endMs,
      courtId: placement.courtId,
      courtLabel: courtLabel.get(placement.courtId) ?? "",
      suggestedCourt: placement.suggestedCourt,
      restWarning: placement.restWarning,
    };
    if (placement.restWarning) restWarningMatchIds.push(placement.itemId);
  }

  return {
    status: "planned",
    timeZone,
    matchMinutes,
    nowMs,
    remainingMatches: items.length,
    placedInConfigured: result.placedInConfigured,
    sessionsNeeded: result.sessionsNeeded,
    daysNeeded: result.daysNeeded,
    extraSessions: result.extraSessions,
    repeatWeekdays: tournament.repeatWeekdays,
    endsAtMs: result.endsAtMs,
    byMatchId,
    restWarningMatchIds,
    sessions: result.sessions.map((session) => ({
      startMs: session.startMs,
      endMs: session.endMs,
      projected: session.projected,
      slotsLeft: session.capacitySlots * courts.length,
      planned: session.placed,
    })),
  };
}

/**
 * "~7:20 PM" in the tournament's timezone. Pass `nowMs` to put the day in
 * front ("Sun, Nov 8 ~7:20 PM") when the time is not today, so a match tomorrow
 * never reads as one tonight, and the same weekday a week later never reads as
 * the same slot.
 */
export function formatPlannedTime(
  ms: number,
  timeZone: string,
  nowMs?: number,
): string {
  const time = `~${formatInZone(ms, timeZone, { hour: "numeric", minute: "2-digit" })}`;
  if (nowMs === undefined || zonedDateString(ms, timeZone) === zonedDateString(nowMs, timeZone)) {
    return time;
  }
  const day = formatInZone(ms, timeZone, { weekday: "short", month: "short", day: "numeric" });
  return `${day} ${time}`;
}

/** "Sat 31 Oct, 8:30 to 11:30 PM": a session's day and hours in the tournament's timezone. */
export function formatPlannedSessionRange(
  startMs: number,
  endMs: number,
  timeZone: string,
): string {
  const day = formatInZone(startMs, timeZone, { weekday: "short", day: "numeric", month: "short" });
  const time = (ms: number) => formatInZone(ms, timeZone, { hour: "numeric", minute: "2-digit" });
  return `${day}, ${time(startMs)} to ${time(endMs)}`;
}

/** "Sat 8 Nov, ~7:20 PM": for places with no day context. */
export function formatPlannedDateTime(ms: number, timeZone: string): string {
  return `${formatInZone(ms, timeZone, {
    weekday: "short",
    day: "numeric",
    month: "short",
  })}, ${formatPlannedTime(ms, timeZone)}`;
}

export async function getTournamentPlan(
  tournamentId: string,
  now: Date = new Date(),
): Promise<TournamentPlan> {
  const tournament = await prisma.tournament.findUnique({
    where: { id: tournamentId },
    include: {
      sessions: true,
      matches: {
        include: {
          entrantA: { include: { members: true } },
          entrantB: { include: { members: true } },
          lineups: true,
          games: { select: { id: true } },
          points: { select: { id: true } },
        },
      },
    },
  });
  if (!tournament) return { status: "unplanned" };

  const timings = await getMatchTimings(tournament.clubId, now.getTime());
  const courts = await prisma.court.findMany({
    where: { clubId: tournament.clubId },
    orderBy: { createdAt: "asc" },
    select: { id: true, label: true },
  });

  const matches: PlanMatchRow[] = tournament.matches.map((match) => {
    const side = (entrantId: string | null, members: { membershipId: string }[]) => {
      if (!entrantId) return [];
      const fielded = match.lineups.filter((row) => row.entrantId === entrantId);
      return fielded.length > 0
        ? fielded.map((row) => row.membershipId)
        : members.map((member) => member.membershipId);
    };
    return {
      id: match.id,
      round: match.round,
      stage: match.stage,
      courtId: match.courtId,
      playRank: match.playRank,
      decided: match.winnerId !== null,
      bye: match.entrantBId === null,
      underway: match.games.length > 0 || match.points.length > 0,
      timing: timings.get(match.id)?.status,
      playerIds: [
        ...side(match.entrantAId, match.entrantA.members),
        ...side(match.entrantBId, match.entrantB?.members ?? []),
      ],
    };
  });

  return computeTournamentPlan({
    tournament: {
      structure: tournament.structure,
      knockoutCutoff: tournament.knockoutCutoff,
      matchMinutes: tournament.matchMinutes,
      timeZone: tournament.timeZone,
      repeatWeekdays: parseWeekdays(tournament.repeatWeekdays),
    },
    sessions: tournament.sessions,
    courts,
    matches,
    nowMs: now.getTime(),
  });
}
