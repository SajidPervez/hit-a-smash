import { prisma } from "@/lib/prisma";
import { getCourtSchedule } from "./courtSchedule";
import { MembershipRole, MembershipStatus } from "@/generated/prisma/enums";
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
