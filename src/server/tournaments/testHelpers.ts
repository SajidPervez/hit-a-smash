import { TournamentFormat, TournamentStructure } from "@/generated/prisma/enums";
import { createTournament, finalizeTournament } from "./tournamentService";
import { enrollMember } from "./enrollmentService";

/**
 * Test-only fixture helper: creates an ENROLLING shell, enrolls the given
 * memberships, and finalizes it — replicating what the old one-shot
 * createTournament used to do, back when it auto-enrolled everyone and
 * built the bracket in the same call. `requestedByUserId` must belong to
 * an admin membership of the club.
 */
export async function createAndFinalizeTournament(input: {
  clubId: string;
  requestedByUserId: string;
  format: TournamentFormat;
  teamSize?: number;
  memberIds: string[];
  groups?: string[][];
  structure?: TournamentStructure;
  knockoutCutoff?: number;
  bestOf3?: boolean;
  knockoutBestOf3?: boolean;
}) {
  const shell = await createTournament({
    clubId: input.clubId,
    requestedByUserId: input.requestedByUserId,
    format: input.format,
    teamSize: input.teamSize,
    structure: input.structure,
    knockoutCutoff: input.knockoutCutoff,
    // The existing service tests were written against the historical
    // always-best-of-3 group/knockout behavior, so fixtures keep it on
    // unless a test explicitly opts into single-game matches. Single-
    // elimination fixtures omit the flag entirely (it's invalid there).
    ...(input.structure === TournamentStructure.GROUP_KNOCKOUT
      ? {
          bestOf3: input.bestOf3 ?? true,
          knockoutBestOf3: input.knockoutBestOf3,
        }
      : {}),
  });

  await Promise.all(
    input.memberIds.map((membershipId) =>
      enrollMember({
        tournamentId: shell.id,
        requestedByUserId: input.requestedByUserId,
        targetMembershipId: membershipId,
      }),
    ),
  );

  return finalizeTournament({
    tournamentId: shell.id,
    requestedByUserId: input.requestedByUserId,
    groups: input.groups,
  });
}
