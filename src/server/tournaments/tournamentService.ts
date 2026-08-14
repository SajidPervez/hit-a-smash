import { prisma } from "@/lib/prisma";
import {
  MembershipStatus,
  TournamentFormat,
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
      await Promise.all(
        pairs.map(([entrantAId, entrantBId]) =>
          tx.match.create({
            data: { tournamentId: tournament.id, round: 1, entrantAId, entrantBId },
          }),
        ),
      );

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
      matches: true,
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
      matches: true,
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
      })),
    })),
  };
}
