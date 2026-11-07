import { prisma } from "@/lib/prisma";
import { getCourtSchedule } from "./courtSchedule";
import { byPlayRank } from "./playOrder";
import {
  MembershipRole,
  MembershipStatus,
  TournamentStatus,
} from "@/generated/prisma/enums";
import {
  isUniqueConstraintConflict,
  runSerializableTransaction,
} from "@/server/db/serializableTransaction";

export class ForbiddenError extends Error {
  constructor() {
    super("Only a club admin can do this");
    this.name = "ForbiddenError";
  }
}

export class CourtNotFoundError extends Error {
  constructor() {
    super("Court not found");
    this.name = "CourtNotFoundError";
  }
}

export class CourtLabelTakenError extends Error {
  constructor(label: string) {
    super(`This club already has a court named "${label}"`);
    this.name = "CourtLabelTakenError";
  }
}

export class MatchNotFoundError extends Error {
  constructor() {
    super("Match not found");
    this.name = "MatchNotFoundError";
  }
}

export class MatchAlreadyDecidedError extends Error {
  constructor() {
    super("A decided match can't get a court assignment");
    this.name = "MatchAlreadyDecidedError";
  }
}

/** A player can't be booked into two matches at the same time; the assignment is refused. */
export class PlayerDoubleBookedError extends Error {
  constructor(playerName: string, otherCourts: string[], courtLabel: string) {
    super(
      `${playerName} is already booked on ${otherCourts.join(" and ")} at the same time, so this match can't go on ${courtLabel}. Put it behind another match, or pick a different court.`,
    );
    this.name = "PlayerDoubleBookedError";
  }
}

export class InvalidCourtLabelError extends Error {
  constructor() {
    super("Court label must be at most 40 characters");
    this.name = "InvalidCourtLabelError";
  }
}

async function requireAdminMembership(clubId: string, userId: string) {
  const membership = await prisma.membership.findUnique({
    where: { userId_clubId: { userId, clubId } },
  });
  if (
    membership?.role !== MembershipRole.ADMIN ||
    membership.status !== MembershipStatus.ACTIVE
  ) {
    throw new ForbiddenError();
  }
  return membership;
}

/**
 * Adds a court to a club. The label defaults to "Court N" (next number after
 * the courts the club already has) and must be unique within the club.
 */
export async function addCourt(input: {
  clubId: string;
  requestedByUserId: string;
  label?: string;
}) {
  await requireAdminMembership(input.clubId, input.requestedByUserId);

  let label = input.label?.trim();
  if (!label) {
    const count = await prisma.court.count({ where: { clubId: input.clubId } });
    label = `Court ${count + 1}`;
  }
  if (label.length > 40) {
    throw new InvalidCourtLabelError();
  }

  try {
    return await prisma.court.create({ data: { clubId: input.clubId, label } });
  } catch (error) {
    if (isUniqueConstraintConflict(error)) {
      throw new CourtLabelTakenError(label);
    }
    throw error;
  }
}

/**
 * Removes a court. Matches pointing at it (decided or not) lose the
 * assignment — a deleted court can't keep a claim on match cards.
 */
export async function removeCourt(input: {
  clubId: string;
  requestedByUserId: string;
  courtId: string;
}) {
  await requireAdminMembership(input.clubId, input.requestedByUserId);

  const court = await prisma.court.findUnique({ where: { id: input.courtId } });
  if (!court || court.clubId !== input.clubId) {
    throw new CourtNotFoundError();
  }

  await prisma.$transaction([
    prisma.match.updateMany({
      where: { courtId: court.id },
      data: { courtId: null, courtAssignedAt: null },
    }),
    prisma.court.delete({ where: { id: court.id } }),
  ]);
}

export async function listCourts(clubId: string) {
  return prisma.court.findMany({ where: { clubId }, orderBy: { createdAt: "asc" } });
}

export class MatchNotOnCourtError extends Error {
  constructor() {
    super("Put the match on a court first, then move it within that court's queue");
    this.name = "MatchNotOnCourtError";
  }
}

/** The move would put a player in two matches at the same time; it is refused. */
export class MoveDoubleBookedError extends Error {
  constructor(playerName: string) {
    super(
      `${playerName} would be in two matches at the same time if this match moved there, so it stays where it is.`,
    );
    this.name = "MoveDoubleBookedError";
  }
}

export type QueueMove = "up" | "down" | "next";

/**
 * Moves a match within its court's queue: one place `up` or `down`, or to
 * `next` (right behind the match that is on court now). Any match can move,
 * including past the one on court now. Only a club admin can; the match must be
 * undecided and on a court.
 *
 * The queue is the club's play order for that court, so a move rewrites the
 * play order of every undecided match in the club's running tournaments (each
 * gets a `playRank`) and then lets the match take its new place. The court
 * queue, the timings, the holds and the time plan all read that order, so they
 * follow. A move that would put a player in two matches at the same time is
 * refused and rolled back, as a court assignment would be.
 */
export async function moveMatchInQueue(input: {
  matchId: string;
  requestedByUserId: string;
  move: QueueMove;
}) {
  return runSerializableTransaction(async (tx) => {
    const match = await tx.match.findUnique({
      where: { id: input.matchId },
      include: { tournament: { select: { clubId: true } } },
    });
    if (!match) throw new MatchNotFoundError();
    const clubId = match.tournament.clubId;
    await requireAdminMembership(clubId, input.requestedByUserId);
    if (match.winnerId !== null) throw new MatchAlreadyDecidedError();
    if (match.courtId === null) throw new MatchNotOnCourtError();

    const before = await getCourtSchedule(clubId, tx);
    const queue = before.queues.find((candidate) => candidate.courtId === match.courtId);
    const ids = queue?.entries.map((entry) => entry.matchId) ?? [];
    const at = ids.indexOf(match.id);
    if (!queue || at < 0) throw new MatchNotOnCourtError();

    // The match to sit in front of, or behind, once moved. No such match
    // (already first or last, or already next) leaves everything as it is.
    let beforeId: string | null = null;
    let afterId: string | null = null;
    if (input.move === "up" && at > 0) beforeId = ids[at - 1];
    if (input.move === "down" && at < ids.length - 1) afterId = ids[at + 1];
    if (input.move === "next") {
      const next = queue.entries.find((entry) => entry.position === 1);
      if (next && next.matchId !== match.id && ids.indexOf(next.matchId) < at) {
        beforeId = next.matchId;
      }
    }
    if (beforeId === null && afterId === null) return match;

    // Every undecided match in the club's running tournaments, in play order.
    const all = byPlayRank(
      await tx.match.findMany({
        where: {
          tournament: { clubId, status: TournamentStatus.ACTIVE },
          winnerId: null,
          entrantBId: { not: null },
        },
        orderBy: [{ tournament: { createdAt: "asc" } }, { round: "asc" }, { id: "asc" }],
        select: { id: true, playRank: true },
      }),
    );
    const order = all.map((row) => row.id).filter((id) => id !== match.id);
    const anchor = order.indexOf((beforeId ?? afterId)!);
    order.splice(beforeId !== null ? anchor : anchor + 1, 0, match.id);

    const rankOf = new Map(all.map((row) => [row.id, row.playRank]));
    for (const [rank, id] of order.entries()) {
      if (rankOf.get(id) !== rank) {
        await tx.match.update({ where: { id }, data: { playRank: rank } });
      }
    }

    // Refuse a move that creates a same-time clash that wasn't there before.
    const clashKey = (warning: { matchIds: string[] }) => [...warning.matchIds].sort().join("|");
    const known = new Set(
      before.warnings.filter((w) => w.kind === "double-booked").map(clashKey),
    );
    const after = await getCourtSchedule(clubId, tx);
    const created = after.warnings.find(
      (warning) => warning.kind === "double-booked" && !known.has(clashKey(warning)),
    );
    if (created) throw new MoveDoubleBookedError(created.playerName ?? "A player");

    return tx.match.findUniqueOrThrow({ where: { id: match.id } });
  });
}

/**
 * Assigns (or clears) a court on a match. Only an admin of the match's club
 * can assign; the match must be undecided; the court must belong to the
 * match's club. Several undecided matches may share a court: they queue on it
 * in play order (see courtSchedule.ts), so the schedule can be planned ahead.
 */
export async function assignMatchCourt(input: {
  matchId: string;
  requestedByUserId: string;
  courtId: string | null;
}) {
  return runSerializableTransaction(async (tx) => {
    const match = await tx.match.findUnique({
      where: { id: input.matchId },
      include: { tournament: { select: { clubId: true } } },
    });
    if (!match) throw new MatchNotFoundError();
    await requireAdminMembership(match.tournament.clubId, input.requestedByUserId);
    if (match.winnerId !== null) {
      throw new MatchAlreadyDecidedError();
    }

    if (input.courtId === null) {
      return tx.match.update({
        where: { id: match.id },
        data: { courtId: null, courtAssignedAt: null },
      });
    }

    const court = await tx.court.findUnique({ where: { id: input.courtId } });
    if (!court || court.clubId !== match.tournament.clubId) {
      throw new CourtNotFoundError();
    }

    const updated = await tx.match.update({
      where: { id: match.id },
      // Keep the original time when it is already on this court, so choosing
      // the same court again doesn't restart its allotted time.
      data: {
        courtId: court.id,
        courtAssignedAt: match.courtId === court.id ? undefined : new Date(),
      },
    });

    // The same player booked into two matches at the same time can't happen:
    // either both on court now, or, once courts run on time, windows that
    // overlap. Judged on the queues as they would be after this assignment, and
    // only when this match is part of it, so an unrelated assignment is never
    // held up by an old clash. (Back-to-back matches are only warned about.) A
    // throw rolls the assignment back.
    const { warnings } = await getCourtSchedule(match.tournament.clubId, tx);
    const clash = warnings.find(
      (warning) =>
        warning.kind === "double-booked" && warning.matchIds.includes(match.id),
    );
    if (clash?.playerName && clash.courts) {
      throw new PlayerDoubleBookedError(
        clash.playerName,
        clash.courts.filter((label) => label !== court.label),
        court.label,
      );
    }
    return updated;
  });
}
