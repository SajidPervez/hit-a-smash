import { prisma } from "@/lib/prisma";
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

export class CourtInUseError extends Error {
  constructor(label: string) {
    super(
      `${label} is already assigned to another undecided match — pick a free court`,
    );
    this.name = "CourtInUseError";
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
    prisma.match.updateMany({ where: { courtId: court.id }, data: { courtId: null } }),
    prisma.court.delete({ where: { id: court.id } }),
  ]);
}

export async function listCourts(clubId: string) {
  return prisma.court.findMany({ where: { clubId }, orderBy: { createdAt: "asc" } });
}

/**
 * Court ids currently held by undecided matches anywhere in the club — the
 * set the assignment UI must treat as unavailable.
 */
export async function listHeldCourtIds(clubId: string) {
  const held = await prisma.match.findMany({
    where: { tournament: { clubId }, winnerId: null, courtId: { not: null } },
    select: { courtId: true },
  });
  return new Set(
    held.flatMap((m) => (m.courtId ? [m.courtId] : [])),
  );
}

/**
 * Assigns (or clears) a court on a match. Only an admin of the match's club
 * can assign; the match must be undecided; the court must belong to the
 * match's club. A court can only sit on one undecided match at a time across
 * the whole club — the overlap check runs inside a serializable transaction,
 * so two admins racing to grab the same court can't both win.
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
        data: { courtId: null },
      });
    }

    const court = await tx.court.findUnique({ where: { id: input.courtId } });
    if (!court || court.clubId !== match.tournament.clubId) {
      throw new CourtNotFoundError();
    }

    const clash = await tx.match.findFirst({
      where: {
        tournament: { clubId: match.tournament.clubId },
        courtId: court.id,
        winnerId: null,
        id: { not: match.id },
      },
    });
    if (clash) {
      throw new CourtInUseError(court.label);
    }

    return tx.match.update({
      where: { id: match.id },
      data: { courtId: court.id },
    });
  });
}
