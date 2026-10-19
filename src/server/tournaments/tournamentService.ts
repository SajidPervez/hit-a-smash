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
import { upsertTournamentStartedActivity } from "@/server/activity/activityService";

import {
  getMaximumEntrants,
  getRequiredMembersForCutoff,
} from "@/lib/tournamentCapacity";
import {
  notifyMembersOfTournamentStartDate,
} from "@/server/tournaments/tournamentNotifications";
import { notifyInBackground } from "@/server/email/emailService";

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

export class InvalidMatchFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidMatchFormatError";
  }
}

export class KnockoutCutoffTooLargeError extends Error {
  constructor(tournamentId: string, cutoff: number, entrantCount: number) {
    super(
      `Tournament ${tournamentId}'s knockout cutoff (${cutoff}) exceeds the ${entrantCount} entrant(s) finalizing would produce. Enroll more members or create a tournament with a smaller cutoff.`,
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
    super("Only a club admin can manage a tournament");
    this.name = "NotAdminError";
  }
}

export class TournamentNotPausableError extends Error {
  constructor(tournamentId: string) {
    super(`Tournament ${tournamentId} can't be paused in its current state`);
    this.name = "TournamentNotPausableError";
  }
}

export class AlreadyFinishedError extends Error {
  constructor(tournamentId: string) {
    super(`Tournament ${tournamentId} is already finished and can't be cancelled`);
    this.name = "AlreadyFinishedError";
  }
}

export class TournamentArchivedError extends Error {
  constructor(tournamentId: string) {
    super(`Tournament ${tournamentId} is archived and can't be edited`);
    this.name = "TournamentArchivedError";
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

function ensureKnockoutCutoffFits(
  tournamentId: string,
  structure: TournamentStructure,
  cutoff: number | null,
  entrantCount: number,
) {
  if (
    structure === TournamentStructure.GROUP_KNOCKOUT &&
    cutoff !== null &&
    cutoff > entrantCount
  ) {
    throw new KnockoutCutoffTooLargeError(
      tournamentId,
      cutoff,
      entrantCount,
    );
  }
}

/**
 * Generates the editable title shown when a tournament is created.
 */
export function getDefaultTournamentTitle(date = new Date()): string {
  return `${new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(date)} Tournament`;
}

/**
 * Validates tournament settings against the club's current active-member
 * count. Shared by createTournament and updateTournamentSettings so both
 * enforce the same cutoff rules.
 */
async function validateTournamentSettings(input: {
  clubId: string;
  format: TournamentFormat;
  teamSize?: number | null;
  structure?: TournamentStructure;
  knockoutCutoff?: number | null;
  bestOf3?: boolean;
}) {
  const structure = input.structure ?? TournamentStructure.SINGLE_ELIMINATION;
  const knockoutCutoff = input.knockoutCutoff ?? undefined;
  if (structure === TournamentStructure.GROUP_KNOCKOUT) {
    if (!knockoutCutoff || knockoutCutoff < 2 || !isPowerOfTwo(knockoutCutoff)) {
      throw new InvalidKnockoutCutoffError(
        "knockoutCutoff is required for GROUP_KNOCKOUT and must be a power of 2, at least 2",
      );
    }
  } else {
    if (knockoutCutoff !== undefined) {
      throw new InvalidKnockoutCutoffError(
        "knockoutCutoff is only valid for GROUP_KNOCKOUT tournaments",
      );
    }
    if (input.bestOf3 !== undefined) {
      throw new InvalidMatchFormatError(
        "bestOf3 is only valid for GROUP_KNOCKOUT tournaments",
      );
    }
  }

  const activeCount = await prisma.membership.count({
    where: { clubId: input.clubId, status: MembershipStatus.ACTIVE },
  });
  if (activeCount < MIN_ACTIVE_MEMBERS) {
    throw new NotEnoughActiveMembersError(input.clubId, activeCount);
  }

  if (structure === TournamentStructure.GROUP_KNOCKOUT) {
    const maxEntrants = getMaximumEntrants(
      activeCount,
      input.format,
      input.teamSize,
    );
    if (knockoutCutoff! > maxEntrants) {
      throw new InvalidKnockoutCutoffError(
        `A knockout cutoff of ${knockoutCutoff} requires at least ${getRequiredMembersForCutoff(knockoutCutoff!, input.format, input.teamSize)} active members for ${input.format.toLowerCase()}, but this club has ${activeCount}. Choose a smaller cutoff.`,
      );
    }
  }

  return { structure, knockoutCutoff: knockoutCutoff ?? null };
}

/**
 * Creates an ENROLLING tournament shell — no entrants or matches yet.
 * Active members self-enroll (or an admin enrolls them) afterward, and an
 * admin finalizes when ready via finalizeTournament.
 */
export async function createTournament(input: {
  clubId: string;
  requestedByUserId: string;
  title?: string;
  format: TournamentFormat;
  teamSize?: number;
  structure?: TournamentStructure;
  knockoutCutoff?: number;
  bestOf3?: boolean;
}) {
  await requireAdminMembership(input.clubId, input.requestedByUserId);

  const { structure } = await validateTournamentSettings(input);

  return prisma.tournament.create({
    data: {
      clubId: input.clubId,
      title: input.title?.trim() || getDefaultTournamentTitle(),
      format: input.format,
      teamSize: input.teamSize,
      status: TournamentStatus.ENROLLING,
      structure,
      knockoutCutoff: input.knockoutCutoff,
      bestOf3:
        structure === TournamentStructure.GROUP_KNOCKOUT &&
        input.bestOf3 === true,
    },
  });
}

/**
 * Replaces the settings of a tournament that is still ENROLLING (no entrants
 * or matches exist yet, so nothing downstream depends on them). Admin only.
 * Enrollments are untouched; cutoff vs. enrolled count is still re-checked
 * at finalization.
 */
export async function updateTournamentSettings(input: {
  tournamentId: string;
  requestedByUserId: string;
  title?: string;
  format: TournamentFormat;
  teamSize?: number;
  structure?: TournamentStructure;
  knockoutCutoff?: number;
  bestOf3?: boolean;
}) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: input.tournamentId },
  });
  if (!tournament) {
    throw new TournamentNotFoundError(input.tournamentId);
  }
  await requireAdminMembership(tournament.clubId, input.requestedByUserId);
  if (tournament.status !== TournamentStatus.ENROLLING) {
    throw new NotEnrollingError(input.tournamentId);
  }

  const { structure, knockoutCutoff } = await validateTournamentSettings({
    clubId: tournament.clubId,
    ...input,
  });

  return prisma.tournament.update({
    where: { id: input.tournamentId },
    data: {
      title: input.title?.trim() || tournament.title,
      format: input.format,
      teamSize: input.format === TournamentFormat.TEAM ? input.teamSize : null,
      structure,
      knockoutCutoff,
      bestOf3:
        structure === TournamentStructure.GROUP_KNOCKOUT &&
        input.bestOf3 === true,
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
  ensureKnockoutCutoffFits(
    input.tournamentId,
    tournament.structure,
    tournament.knockoutCutoff,
    groups.length,
  );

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

  ensureKnockoutCutoffFits(
    input.tournamentId,
    tournament.structure,
    tournament.knockoutCutoff,
    entrantDrafts.length,
  );

  const tournamentId = await prisma.$transaction(
    async (tx) => {
      await tx.tournament.update({
        where: { id: input.tournamentId },
        data: { status: TournamentStatus.ACTIVE },
      });
      await upsertTournamentStartedActivity(tx, input.tournamentId);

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

const TOURNAMENT_LIST_STATUS_PRIORITY: Record<TournamentStatus, number> = {
  [TournamentStatus.ACTIVE]: 0,
  [TournamentStatus.ENROLLING]: 1,
  [TournamentStatus.PAUSED]: 2,
  [TournamentStatus.COMPLETED]: 3,
  [TournamentStatus.CANCELLED]: 4,
};

export async function listTournamentsForClub(clubId: string) {
  const tournaments = await prisma.tournament.findMany({
    where: { clubId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    include: { _count: { select: { entrants: true } } },
  });

  // Array.prototype.sort is stable, so ties keep the most-recent-first
  // order from the query above.
  return tournaments.sort(
    (a, b) =>
      TOURNAMENT_LIST_STATUS_PRIORITY[a.status] -
      TOURNAMENT_LIST_STATUS_PRIORITY[b.status],
  );
}

export async function getTournamentById(tournamentId: string) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: tournamentId },
    include: {
      entrants: {
        // Stable order: entrant colors/numbers are assigned by list position.
        orderBy: { id: "asc" },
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
        skillLevel: m.membership.skillLevel,
      })),
    })),
  };
}

export async function pauseTournament(input: {
  tournamentId: string;
  requestedByUserId: string;
}) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: input.tournamentId },
  });
  if (!tournament) {
    throw new TournamentNotFoundError(input.tournamentId);
  }

  await requireAdminMembership(tournament.clubId, input.requestedByUserId);
  if (
    tournament.status !== TournamentStatus.ENROLLING &&
    tournament.status !== TournamentStatus.ACTIVE
  ) {
    throw new TournamentNotPausableError(input.tournamentId);
  }

  return prisma.tournament.update({
    where: { id: input.tournamentId },
    data: { status: TournamentStatus.PAUSED },
  });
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
  if (
    requesterMembership?.role !== MembershipRole.ADMIN ||
    requesterMembership.status !== MembershipStatus.ACTIVE
  ) {
    throw new NotAdminError();
  }

  if (
    tournament.status !== TournamentStatus.ENROLLING &&
    tournament.status !== TournamentStatus.ACTIVE &&
    tournament.status !== TournamentStatus.PAUSED
  ) {
    throw new AlreadyFinishedError(input.tournamentId);
  }

  return prisma.tournament.update({
    where: { id: input.tournamentId },
    data: { status: TournamentStatus.CANCELLED },
  });
}

/**
 * Sets (or clears) the tournament's start date. Allowed while the tournament
 * can still change — ENROLLING, ACTIVE, or PAUSED — and rejected once
 * archived (COMPLETED/CANCELLED). When the date is first set or changed, the
 * club's active members are emailed in the background.
 */
export async function setTournamentStartDate(input: {
  tournamentId: string;
  requestedByUserId: string;
  /** Parsed start date, or null to clear. */
  startsAt: Date | null;
  /** Origin of the request, used to build the email's tournament link. */
  origin: string;
}) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: input.tournamentId },
  });
  if (!tournament) {
    throw new TournamentNotFoundError(input.tournamentId);
  }

  await requireAdminMembership(tournament.clubId, input.requestedByUserId);
  if (
    tournament.status === TournamentStatus.COMPLETED ||
    tournament.status === TournamentStatus.CANCELLED
  ) {
    throw new TournamentArchivedError(input.tournamentId);
  }

  const startsAtChanged =
    input.startsAt === null
      ? tournament.startsAt !== null
      : tournament.startsAt?.getTime() !== input.startsAt.getTime();

  const updated = await prisma.tournament.update({
    where: { id: input.tournamentId },
    data: { startsAt: input.startsAt },
  });

  if (startsAtChanged && input.startsAt !== null) {
    notifyInBackground(() =>
      notifyMembersOfTournamentStartDate({
        tournamentId: input.tournamentId,
        startsAt: input.startsAt!,
        origin: input.origin,
      }),
    );
  }

  return updated;
}
