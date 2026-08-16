import { prisma } from "@/lib/prisma";
import {
  MembershipRole,
  MembershipStatus,
  TournamentFormat,
  TournamentStatus,
} from "@/generated/prisma/enums";
import { buildEntrants, seedBracket } from "./pairingEngine";

const MIN_ACTIVE_MEMBERS = 4;

export class NotEnoughActiveMembersError extends Error {
  constructor(clubId: string, activeCount: number) {
    super(
      `Club ${clubId} has ${activeCount} active member(s); at least ${MIN_ACTIVE_MEMBERS} are required to start a tournament`,
    );
    this.name = "NotEnoughActiveMembersError";
  }
}

export class ForbiddenError extends Error {
  constructor() {
    super("You must be an active member of this club to organize a tournament");
    this.name = "ForbiddenError";
  }
}

export class TournamentNotFoundError extends Error {
  constructor(tournamentId: string) {
    super(`No tournament found with id: ${tournamentId}`);
    this.name = "TournamentNotFoundError";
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

/**
 * Creates matches for a round, sequentially so their `id` order matches
 * bracket order. A pair with no opponent (bye) is auto-decided immediately.
 */
export async function createRoundMatches(
  db: Pick<typeof prisma, "match">,
  tournamentId: string,
  round: number,
  pairs: Array<[string, string | null]>,
) {
  for (const [entrantAId, entrantBId] of pairs) {
    await db.match.create({
      data: {
        tournamentId,
        round,
        entrantAId,
        entrantBId,
        winnerId: entrantBId === null ? entrantAId : null,
      },
    });
  }
}

export async function createTournament(input: {
  clubId: string;
  requestedByUserId: string;
  format: TournamentFormat;
  teamSize?: number;
}) {
  const activeMembers = await prisma.membership.findMany({
    where: { clubId: input.clubId, status: MembershipStatus.ACTIVE },
  });
  if (
    !activeMembers.some((m) => m.userId === input.requestedByUserId)
  ) {
    throw new ForbiddenError();
  }
  if (activeMembers.length < MIN_ACTIVE_MEMBERS) {
    throw new NotEnoughActiveMembersError(input.clubId, activeMembers.length);
  }

  const entrantDrafts = buildEntrants(
    activeMembers.map((m) => ({
      membershipId: m.id,
      skillLevel: m.skillLevel!,
    })),
    input.format,
    input.teamSize,
  );

  const tournamentId = await prisma.$transaction(
    async (tx) => {
      const tournament = await tx.tournament.create({
        data: {
          clubId: input.clubId,
          format: input.format,
          teamSize: input.teamSize,
          status: TournamentStatus.ACTIVE,
        },
      });

      const entrants = await Promise.all(
        entrantDrafts.map((draft) =>
          tx.entrant.create({
            data: {
              tournamentId: tournament.id,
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

      const pairs = seedBracket(
        entrants.map((e) => ({ id: e.id, avgSkill: e.avgSkill })),
      );
      await createRoundMatches(tx, tournament.id, 1, pairs);

      return tournament.id;
    },
    // Default interactive-transaction timeout (5s) is too tight once this
    // runs against a real network Postgres instead of local SQLite.
    { timeout: 20000 },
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
  });
}

export async function getTournamentById(tournamentId: string) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: tournamentId },
    include: {
      entrants: {
        include: { members: { include: { membership: { include: { user: true } } } } },
      },
      matches: { orderBy: [{ round: "asc" }, { id: "asc" }] },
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

  if (tournament.status !== TournamentStatus.ACTIVE) {
    throw new AlreadyFinishedError(input.tournamentId);
  }

  return prisma.tournament.update({
    where: { id: input.tournamentId },
    data: { status: TournamentStatus.CANCELLED },
  });
}
