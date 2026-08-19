import { prisma } from "@/lib/prisma";
import {
  MembershipRole,
  MembershipStatus,
  TournamentFormat,
  TournamentStatus,
  TournamentStructure,
  MatchStage,
} from "@/generated/prisma/enums";
import {
  buildEntrants,
  buildEntrantsFromGroups,
  seedBracket,
} from "./pairingEngine";
import { generateRoundRobinSchedule } from "./roundRobinSchedule";

const MIN_ACTIVE_MEMBERS = 4;

export class NotEnoughActiveMembersError extends Error {
  constructor(clubId: string, activeCount: number) {
    super(
      `Club ${clubId} has ${activeCount} active member(s); at least ${MIN_ACTIVE_MEMBERS} are required to open a tournament for enrollment`,
    );
    this.name = "NotEnoughActiveMembersError";
  }
}

export class NotEnoughEnrolledError extends Error {
  constructor(tournamentId: string, enrolledCount: number) {
    super(
      `Tournament ${tournamentId} has ${enrolledCount} enrolled member(s); at least ${MIN_ACTIVE_MEMBERS} are required to finalize`,
    );
    this.name = "NotEnoughEnrolledError";
  }
}

export class InvalidKnockoutCutoffError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidKnockoutCutoffError";
  }
}

export class KnockoutCutoffTooLargeError extends Error {
  constructor(tournamentId: string, cutoff: number, entrantCount: number) {
    super(
      `Tournament ${tournamentId}'s knockout cutoff (${cutoff}) exceeds the ${entrantCount} entrant(s) finalizing would produce`,
    );
    this.name = "KnockoutCutoffTooLargeError";
  }
}

export class ForbiddenError extends Error {
  constructor() {
    super("Only a club admin can do this");
    this.name = "ForbiddenError";
  }
}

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

export class NotAdminError extends Error {
  constructor() {
    super("Only a club admin can cancel a tournament");
    this.name = "NotAdminError";
  }
}

export class AlreadyFinishedError extends Error {
  constructor(tournamentId: string) {
    super(`Tournament ${tournamentId} is already finished and can't be cancelled`);
    this.name = "AlreadyFinishedError";
  }
}

async function requireAdminMembership(clubId: string, userId: string) {
  const membership = await prisma.membership.findUnique({
    where: { userId_clubId: { userId, clubId } },
  });
  if (membership?.role !== MembershipRole.ADMIN) {
    throw new ForbiddenError();
  }
  return membership;
}

/**
 * Creates matches for a round, sequentially so their `id` order matches
 * bracket order. A pair with no opponent (bye) is auto-decided immediately.
 * `stage` is only meaningful for GROUP_KNOCKOUT tournaments (GROUP for
 * round-robin matches, KNOCKOUT for bracket matches) — single-elimination
 * call sites omit it and leave Match.stage null, as before.
 */
export async function createRoundMatches(
  db: Pick<typeof prisma, "match">,
  tournamentId: string,
  round: number,
  pairs: Array<[string, string | null]>,
  stage?: MatchStage,
) {
  for (const [entrantAId, entrantBId] of pairs) {
    await db.match.create({
      data: {
        tournamentId,
        round,
        stage,
        entrantAId,
        entrantBId,
        winnerId: entrantBId === null ? entrantAId : null,
      },
    });
  }
}

function isPowerOfTwo(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0;
}

/**
 * Creates an ENROLLING tournament shell — no entrants or matches yet.
 * Active members self-enroll (or an admin enrolls them) afterward, and an
 * admin finalizes when ready via finalizeTournament.
 */
export async function createTournament(input: {
  clubId: string;
  requestedByUserId: string;
  format: TournamentFormat;
  teamSize?: number;
  structure?: TournamentStructure;
  knockoutCutoff?: number;
}) {
  await requireAdminMembership(input.clubId, input.requestedByUserId);

  const structure = input.structure ?? TournamentStructure.SINGLE_ELIMINATION;
  if (structure === TournamentStructure.GROUP_KNOCKOUT) {
    if (
      !input.knockoutCutoff ||
      input.knockoutCutoff < 2 ||
      !isPowerOfTwo(input.knockoutCutoff)
    ) {
      throw new InvalidKnockoutCutoffError(
        "knockoutCutoff is required for GROUP_KNOCKOUT and must be a power of 2, at least 2",
      );
    }
  } else if (input.knockoutCutoff !== undefined) {
    throw new InvalidKnockoutCutoffError(
      "knockoutCutoff is only valid for GROUP_KNOCKOUT tournaments",
    );
  }

  const activeCount = await prisma.membership.count({
    where: { clubId: input.clubId, status: MembershipStatus.ACTIVE },
  });
  if (activeCount < MIN_ACTIVE_MEMBERS) {
    throw new NotEnoughActiveMembersError(input.clubId, activeCount);
  }

  return prisma.tournament.create({
    data: {
      clubId: input.clubId,
      format: input.format,
      teamSize: input.teamSize,
      status: TournamentStatus.ENROLLING,
      structure,
      knockoutCutoff: input.knockoutCutoff,
    },
  });
}

async function loadEnrolledMembers(tournamentId: string) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: tournamentId },
  });
  if (!tournament) {
    throw new TournamentNotFoundError(tournamentId);
  }

  const enrollments = await prisma.enrollment.findMany({
    where: { tournamentId },
    include: { membership: { include: { user: true } } },
  });

  return {
    tournament,
    enrollments,
    members: enrollments.map((e) => ({
      membershipId: e.membershipId,
      skillLevel: e.membership.skillLevel!,
    })),
  };
}

/**
 * Read-only preview of how the currently enrolled roster would be paired
 * into entrants if finalized right now (auto snake draft by skill), for
 * the admin's finalize/reshuffle screen.
 */
export async function previewFinalizePairing(input: {
  tournamentId: string;
  requestedByUserId: string;
}) {
  const { tournament, enrollments, members } = await loadEnrolledMembers(
    input.tournamentId,
  );
  await requireAdminMembership(tournament.clubId, input.requestedByUserId);
  if (tournament.status !== TournamentStatus.ENROLLING) {
    throw new NotEnrollingError(input.tournamentId);
  }
  if (members.length < MIN_ACTIVE_MEMBERS) {
    throw new NotEnoughEnrolledError(input.tournamentId, members.length);
  }

  const nameByMembershipId = new Map(
    enrollments.map((e) => [e.membershipId, e.membership.user.name]),
  );
  const groups = buildEntrants(members, tournament.format, tournament.teamSize ?? undefined);

  return groups.map((g) => ({
    avgSkill: g.avgSkill,
    members: g.memberIds.map((id) => ({
      membershipId: id,
      name: nameByMembershipId.get(id)!,
    })),
  }));
}

/**
 * Finalizes an ENROLLING tournament: pairs the enrolled roster into
 * entrants (auto snake draft, or the admin's reshuffled `groups`) and
 * generates round 1, moving the tournament to ACTIVE.
 */
export async function finalizeTournament(input: {
  tournamentId: string;
  requestedByUserId: string;
  groups?: string[][];
}) {
  const { tournament, members } = await loadEnrolledMembers(input.tournamentId);
  await requireAdminMembership(tournament.clubId, input.requestedByUserId);
  if (tournament.status !== TournamentStatus.ENROLLING) {
    throw new NotEnrollingError(input.tournamentId);
  }
  if (members.length < MIN_ACTIVE_MEMBERS) {
    throw new NotEnoughEnrolledError(input.tournamentId, members.length);
  }

  const teamSize = tournament.teamSize ?? undefined;
  const entrantDrafts = input.groups
    ? buildEntrantsFromGroups(input.groups, members, tournament.format, teamSize)
    : buildEntrants(members, tournament.format, teamSize);

  if (
    tournament.structure === TournamentStructure.GROUP_KNOCKOUT &&
    tournament.knockoutCutoff! > entrantDrafts.length
  ) {
    throw new KnockoutCutoffTooLargeError(
      input.tournamentId,
      tournament.knockoutCutoff!,
      entrantDrafts.length,
    );
  }

  const tournamentId = await prisma.$transaction(
    async (tx) => {
      await tx.tournament.update({
        where: { id: input.tournamentId },
        data: { status: TournamentStatus.ACTIVE },
      });

      const entrants = await Promise.all(
        entrantDrafts.map((draft) =>
          tx.entrant.create({
            data: {
              tournamentId: input.tournamentId,
              avgSkill: draft.avgSkill,
              members: {
                create: draft.memberIds.map((membershipId) => ({
                  membershipId,
                })),
              },
            },
          }),
        ),
      );

      if (tournament.structure === TournamentStructure.GROUP_KNOCKOUT) {
        const schedule = generateRoundRobinSchedule(entrants.map((e) => e.id));
        for (const round of schedule) {
          const realPairs: Array<[string, string | null]> = round.pairings
            .filter((p) => p.entrantBId !== null)
            .map((p) => [p.entrantAId, p.entrantBId]);
          if (realPairs.length > 0) {
            await createRoundMatches(
              tx,
              input.tournamentId,
              round.round,
              realPairs,
              MatchStage.GROUP,
            );
          }
        }
      } else {
        const pairs = seedBracket(
          entrants.map((e) => ({ id: e.id, avgSkill: e.avgSkill })),
        );
        await createRoundMatches(tx, input.tournamentId, 1, pairs);
      }

      return input.tournamentId;
    },
    // Default interactive-transaction timeout (5s) is too tight once this
    // runs against a real network Postgres instead of local SQLite. A
    // GROUP_KNOCKOUT finalize can create many more matches than a
    // single-elimination round 1 (up to n(n-1)/2 across the whole
    // round-robin schedule), so this needs more headroom than 20s gave
    // single-elimination.
    { timeout: 60000 },
  );

  return prisma.tournament.findUniqueOrThrow({
    where: { id: tournamentId },
    include: {
      entrants: { include: { members: true } },
      matches: { orderBy: [{ round: "asc" }, { id: "asc" }] },
    },
  });
}

export async function listTournamentsForClub(clubId: string) {
  return prisma.tournament.findMany({
    where: { clubId },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { entrants: true } } },
  });
}

export async function getTournamentById(tournamentId: string) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: tournamentId },
    include: {
      entrants: {
        include: { members: { include: { membership: { include: { user: true } } } } },
      },
      matches: {
        orderBy: [{ round: "asc" }, { id: "asc" }],
        include: { games: { orderBy: { gameNumber: "asc" } } },
      },
    },
  });
  if (!tournament) return null;

  return {
    ...tournament,
    entrants: tournament.entrants.map((e) => ({
      ...e,
      members: e.members.map((m) => ({
        membershipId: m.membershipId,
        name: m.membership.user.name,
        userId: m.membership.userId,
      })),
    })),
  };
}

export async function cancelTournament(input: {
  tournamentId: string;
  requestedByUserId: string;
}) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: input.tournamentId },
  });
  if (!tournament) {
    throw new TournamentNotFoundError(input.tournamentId);
  }

  const requesterMembership = await prisma.membership.findUnique({
    where: {
      userId_clubId: {
        userId: input.requestedByUserId,
        clubId: tournament.clubId,
      },
    },
  });
  if (requesterMembership?.role !== MembershipRole.ADMIN) {
    throw new NotAdminError();
  }

  if (
    tournament.status !== TournamentStatus.ENROLLING &&
    tournament.status !== TournamentStatus.ACTIVE
  ) {
    throw new AlreadyFinishedError(input.tournamentId);
  }

  return prisma.tournament.update({
    where: { id: input.tournamentId },
    data: { status: TournamentStatus.CANCELLED },
  });
}
