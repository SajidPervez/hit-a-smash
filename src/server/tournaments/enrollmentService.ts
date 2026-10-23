import { prisma } from "@/lib/prisma";
import { MembershipRole, MembershipStatus, TournamentStatus } from "@/generated/prisma/enums";

export class TournamentNotFoundError extends Error {
  constructor(tournamentId: string) {
    super(`No tournament found with id: ${tournamentId}`);
    this.name = "TournamentNotFoundError";
  }
}

export class NotEnrollingError extends Error {
  constructor(tournamentId: string) {
    super(`Tournament ${tournamentId} isn't open for enrollment`);
    this.name = "NotEnrollingError";
  }
}

export class NotActiveMemberError extends Error {
  constructor() {
    super("Only an active member of this club can be enrolled");
    this.name = "NotActiveMemberError";
  }
}

export class ForbiddenError extends Error {
  constructor() {
    super("Only a club admin can enroll or remove another member");
    this.name = "ForbiddenError";
  }
}

export class AlreadyEnrolledError extends Error {
  constructor(membershipId: string) {
    super(`Membership ${membershipId} is already enrolled in this tournament`);
    this.name = "AlreadyEnrolledError";
  }
}

export class NotEnrolledError extends Error {
  constructor(membershipId: string) {
    super(`Membership ${membershipId} isn't enrolled in this tournament`);
    this.name = "NotEnrolledError";
  }
}

async function loadEnrollingTournament(tournamentId: string) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: tournamentId },
  });
  if (!tournament) {
    throw new TournamentNotFoundError(tournamentId);
  }
  if (tournament.status !== TournamentStatus.ENROLLING) {
    throw new NotEnrollingError(tournamentId);
  }
  return tournament;
}

/**
 * The admin's odd-player choice only applies to the roster it was made for:
 * when the roster changes, clear it so an odd count warns again.
 */
async function resetOddPlayerStrategy(tournamentId: string) {
  // A draft draw shown to members was built for the old roster too. Only the
  // draft is dropped: draftDrawPublishedAt stays set (a manual withdrawal
  // clears it), which is how the admin is told it was withdrawn.
  await prisma.tournament.updateMany({
    where: {
      id: tournamentId,
      OR: [{ oddPlayerStrategy: { not: null } }, { draftDraw: { not: null } }],
    },
    data: { oddPlayerStrategy: null, draftDraw: null },
  });
}

async function requesterMembership(clubId: string, userId: string) {
  return prisma.membership.findUnique({
    where: { userId_clubId: { userId, clubId } },
  });
}

/**
 * Enrolls a member in an ENROLLING tournament. If targetMembershipId is
 * omitted, the requester self-enrolls their own membership in the
 * tournament's club. If provided, only an admin may enroll a membership
 * other than their own (enrolledByAdmin: true).
 */
export async function enrollMember(input: {
  tournamentId: string;
  requestedByUserId: string;
  targetMembershipId?: string;
}) {
  const tournament = await loadEnrollingTournament(input.tournamentId);
  const requester = await requesterMembership(
    tournament.clubId,
    input.requestedByUserId,
  );

  let target = requester;
  let enrolledByAdmin = false;
  if (input.targetMembershipId && input.targetMembershipId !== requester?.id) {
    if (requester?.role !== MembershipRole.ADMIN) {
      throw new ForbiddenError();
    }
    target = await prisma.membership.findUnique({
      where: { id: input.targetMembershipId },
    });
    enrolledByAdmin = true;
  }

  if (
    !target ||
    target.clubId !== tournament.clubId ||
    target.status !== MembershipStatus.ACTIVE
  ) {
    throw new NotActiveMemberError();
  }

  const existing = await prisma.enrollment.findUnique({
    where: {
      tournamentId_membershipId: {
        tournamentId: input.tournamentId,
        membershipId: target.id,
      },
    },
  });
  if (existing) {
    throw new AlreadyEnrolledError(target.id);
  }

  const enrollment = await prisma.enrollment.create({
    data: {
      tournamentId: input.tournamentId,
      membershipId: target.id,
      enrolledByAdmin,
    },
  });
  await resetOddPlayerStrategy(input.tournamentId);
  return enrollment;
}

/**
 * Removes an enrollment from an ENROLLING tournament. Allowed if the
 * target membership belongs to the requester (self-unenroll) or the
 * requester is a club admin (bench/remove).
 */
export async function unenrollMember(input: {
  tournamentId: string;
  requestedByUserId: string;
  targetMembershipId: string;
}) {
  const tournament = await loadEnrollingTournament(input.tournamentId);
  const requester = await requesterMembership(
    tournament.clubId,
    input.requestedByUserId,
  );

  if (
    requester?.id !== input.targetMembershipId &&
    requester?.role !== MembershipRole.ADMIN
  ) {
    throw new ForbiddenError();
  }

  const existing = await prisma.enrollment.findUnique({
    where: {
      tournamentId_membershipId: {
        tournamentId: input.tournamentId,
        membershipId: input.targetMembershipId,
      },
    },
  });
  if (!existing) {
    throw new NotEnrolledError(input.targetMembershipId);
  }

  await prisma.enrollment.delete({ where: { id: existing.id } });
  await resetOddPlayerStrategy(input.tournamentId);
}

export async function listEnrollments(tournamentId: string) {
  const enrollments = await prisma.enrollment.findMany({
    where: { tournamentId },
    include: { membership: { include: { user: true } } },
    orderBy: { createdAt: "asc" },
  });

  return enrollments.map((e) => ({
    membershipId: e.membershipId,
    name: e.membership.user.name,
    skillLevel: e.membership.skillLevel,
    enrolledByAdmin: e.enrolledByAdmin,
  }));
}
