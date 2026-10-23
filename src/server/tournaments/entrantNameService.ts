import {
  MembershipRole,
  MembershipStatus,
  TournamentStatus,
} from "@/generated/prisma/enums";
import { runSerializableTransaction } from "@/server/db/serializableTransaction";
import { MAX_TEAM_NAME_LENGTH } from "@/lib/teamName";

/**
 * Team names. An entrant can be given a name by its own members or a club
 * admin, shown next to its players everywhere the entrant appears.
 */

export { MAX_TEAM_NAME_LENGTH };

export class EntrantNotFoundError extends Error {
  constructor() {
    super("Team not found");
    this.name = "EntrantNotFoundError";
  }
}

export class NotYourTeamError extends Error {
  constructor() {
    super("Only the members of this team or a club admin can name it");
    this.name = "NotYourTeamError";
  }
}

export class TournamentFinishedError extends Error {
  constructor() {
    super("This tournament has finished, so team names can't be changed");
    this.name = "TournamentFinishedError";
  }
}

export class InvalidTeamNameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidTeamNameError";
  }
}

export class TeamNameTakenError extends Error {
  constructor(name: string) {
    super(`Another team in this tournament is already called "${name}"`);
    this.name = "TeamNameTakenError";
  }
}

/**
 * Trims and tidies a name. Returns null for "no name" (empty or null clears
 * it). Rejects control and invisible formatting characters (which could hide
 * text or reorder it on screen) and anything over the length limit.
 */
export function normalizeTeamName(raw: string | null): string | null {
  if (raw === null) return null;
  const name = raw.replace(/\s+/g, " ").trim();
  if (name === "") return null;
  if ([...name].length > MAX_TEAM_NAME_LENGTH) {
    throw new InvalidTeamNameError(
      `Team names can be at most ${MAX_TEAM_NAME_LENGTH} characters`,
    );
  }
  if (/[\p{Cc}\p{Cf}]/u.test(name)) {
    throw new InvalidTeamNameError(
      "Team names can't contain control or invisible characters",
    );
  }
  return name;
}

/**
 * Sets (or clears, with null or empty) an entrant's team name. Allowed for an
 * ACTIVE member of that entrant or an ACTIVE club admin, until the tournament
 * is completed or cancelled. Names are unique within a tournament, ignoring
 * case.
 */
export async function setEntrantName(input: {
  entrantId: string;
  requestedByUserId: string;
  name: string | null;
}) {
  const name = normalizeTeamName(input.name);

  return runSerializableTransaction(async (tx) => {
    const entrant = await tx.entrant.findUnique({
      where: { id: input.entrantId },
      include: {
        tournament: { select: { id: true, clubId: true, status: true } },
        members: {
          include: { membership: { select: { userId: true, status: true } } },
        },
      },
    });
    if (!entrant) throw new EntrantNotFoundError();

    let allowed = entrant.members.some(
      (member) =>
        member.membership.userId === input.requestedByUserId &&
        member.membership.status === MembershipStatus.ACTIVE,
    );
    if (!allowed) {
      const adminMembership = await tx.membership.findUnique({
        where: {
          userId_clubId: {
            userId: input.requestedByUserId,
            clubId: entrant.tournament.clubId,
          },
        },
      });
      allowed =
        adminMembership?.role === MembershipRole.ADMIN &&
        adminMembership.status === MembershipStatus.ACTIVE;
    }
    if (!allowed) throw new NotYourTeamError();

    if (
      entrant.tournament.status === TournamentStatus.COMPLETED ||
      entrant.tournament.status === TournamentStatus.CANCELLED
    ) {
      throw new TournamentFinishedError();
    }

    if (name) {
      const others = await tx.entrant.findMany({
        where: {
          tournamentId: entrant.tournament.id,
          id: { not: entrant.id },
          name: { not: null },
        },
        select: { name: true },
      });
      const wanted = name.toLowerCase();
      if (others.some((other) => other.name?.toLowerCase() === wanted)) {
        throw new TeamNameTakenError(name);
      }
    }

    return tx.entrant.update({
      where: { id: entrant.id },
      data: { name },
    });
  });
}
