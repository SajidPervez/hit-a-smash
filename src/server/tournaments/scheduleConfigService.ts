import { prisma } from "@/lib/prisma";
import { TournamentStatus } from "@/generated/prisma/enums";
import { runSerializableTransaction } from "@/server/db/serializableTransaction";
import { isValidTimeZone, zonedWallTimeToEpochMs } from "@/lib/zonedTime";
import { serializeWeekdays } from "@/lib/weekdays";
import {
  requireAdminMembership,
  TournamentArchivedError,
  TournamentNotFoundError,
} from "./tournamentService";

export const MIN_MATCH_MINUTES = 5;
export const MAX_MATCH_MINUTES = 180;
export const MAX_SESSIONS = 60;

export class InvalidScheduleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidScheduleError";
  }
}

export type ScheduleSessionInput = {
  /** "YYYY-MM-DD" */
  date: string;
  /** "HH:mm" on that date, in the tournament's timezone. */
  startTime: string;
  endTime: string;
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const isRealDate = (date: string) =>
  DATE_PATTERN.test(date) &&
  new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;

const label = (s: ScheduleSessionInput) => `${s.date} ${s.startTime}–${s.endTime}`;

/** Throws InvalidScheduleError, with a message an admin can act on. */
export function validateScheduleConfig(input: {
  timeZone: string | null;
  matchMinutes: number | null;
  sessions: ScheduleSessionInput[];
  /** Weekdays extra sessions fall on (0 = Sunday); null or omitted = every day. */
  repeatWeekdays?: number[] | null;
}): void {
  const { timeZone, matchMinutes, sessions, repeatWeekdays } = input;

  if (matchMinutes === null && sessions.length === 0) return; // clearing the plan

  if (sessions.length === 0) {
    throw new InvalidScheduleError("Add at least one session, or clear the minutes per match");
  }
  if (matchMinutes === null) {
    throw new InvalidScheduleError("Set the average minutes per match");
  }
  if (sessions.length > MAX_SESSIONS) {
    throw new InvalidScheduleError(`At most ${MAX_SESSIONS} sessions`);
  }
  if (
    !Number.isInteger(matchMinutes) ||
    matchMinutes < MIN_MATCH_MINUTES ||
    matchMinutes > MAX_MATCH_MINUTES
  ) {
    throw new InvalidScheduleError(
      `Minutes per match must be a whole number from ${MIN_MATCH_MINUTES} to ${MAX_MATCH_MINUTES}`,
    );
  }
  if (!timeZone || !isValidTimeZone(timeZone)) {
    throw new InvalidScheduleError("That isn't a valid timezone");
  }
  if (
    repeatWeekdays &&
    (repeatWeekdays.length === 0 ||
      repeatWeekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6))
  ) {
    throw new InvalidScheduleError("Pick at least one weekday for extra sessions");
  }

  for (const session of sessions) {
    if (!isRealDate(session.date)) {
      throw new InvalidScheduleError(`${session.date || "A session"} isn't a valid date`);
    }
    if (!TIME_PATTERN.test(session.startTime) || !TIME_PATTERN.test(session.endTime)) {
      throw new InvalidScheduleError(`Session ${session.date}: times must look like 18:00`);
    }
    if (session.endTime <= session.startTime) {
      throw new InvalidScheduleError(
        `Session ${label(session)} must end after it starts`,
      );
    }
    const minutes =
      (zonedWallTimeToEpochMs(session.date, session.endTime, timeZone) -
        zonedWallTimeToEpochMs(session.date, session.startTime, timeZone)) /
      60_000;
    if (minutes < matchMinutes) {
      throw new InvalidScheduleError(
        `Session ${label(session)} is shorter than one ${matchMinutes}-minute match`,
      );
    }
  }

  const ordered = [...sessions].sort(
    (a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime),
  );
  for (let i = 1; i < ordered.length; i++) {
    const previous = ordered[i - 1];
    const current = ordered[i];
    if (previous.date === current.date && current.startTime < previous.endTime) {
      throw new InvalidScheduleError(
        `Sessions ${label(previous)} and ${label(current)} overlap`,
      );
    }
  }
}

/**
 * Replaces the court time a tournament has to play in: its sessions, the
 * average minutes per match and the timezone those wall-clock times are in.
 * Passing no sessions and no minutes clears the plan. Admin only, and not
 * once the tournament is archived.
 */
export async function setScheduleConfig(input: {
  tournamentId: string;
  requestedByUserId: string;
  timeZone: string | null;
  matchMinutes: number | null;
  sessions: ScheduleSessionInput[];
  /** Weekdays extra sessions fall on (0 = Sunday); null or omitted = every day. */
  repeatWeekdays?: number[] | null;
}) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: input.tournamentId },
  });
  if (!tournament) throw new TournamentNotFoundError(input.tournamentId);
  await requireAdminMembership(tournament.clubId, input.requestedByUserId);
  if (
    tournament.status === TournamentStatus.COMPLETED ||
    tournament.status === TournamentStatus.CANCELLED
  ) {
    throw new TournamentArchivedError(input.tournamentId);
  }

  validateScheduleConfig(input);
  const clearing = input.matchMinutes === null && input.sessions.length === 0;

  return runSerializableTransaction(async (tx) => {
    await tx.tournamentSession.deleteMany({
      where: { tournamentId: input.tournamentId },
    });
    if (input.sessions.length > 0) {
      await tx.tournamentSession.createMany({
        data: input.sessions.map((session) => ({
          tournamentId: input.tournamentId,
          date: session.date,
          startTime: session.startTime,
          endTime: session.endTime,
        })),
      });
    }
    await tx.tournament.update({
      where: { id: input.tournamentId },
      data: {
        matchMinutes: clearing ? null : input.matchMinutes,
        timeZone: clearing ? null : input.timeZone,
        repeatWeekdays: clearing ? null : serializeWeekdays(input.repeatWeekdays ?? null),
      },
    });
    return tx.tournament.findUniqueOrThrow({
      where: { id: input.tournamentId },
      include: {
        sessions: { orderBy: [{ date: "asc" }, { startTime: "asc" }] },
      },
    });
  });
}
