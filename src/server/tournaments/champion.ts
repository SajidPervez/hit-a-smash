import { prisma } from "@/lib/prisma";
import {
  MatchStage,
  TournamentStatus,
  TournamentStructure,
} from "@/generated/prisma/enums";

export type TournamentChampion = {
  /** The team's own name, when the entrant was given one. */
  teamName: string | null;
  playerNames: string[];
};

/**
 * Who won a finished tournament: the winner of its last match (the knockout
 * Final for Group + Knockout, the last round for single elimination). Null
 * while the tournament is still going, or if it ended without a Final result.
 */
export async function getTournamentChampion(tournament: {
  id: string;
  structure: string;
  status: string;
}): Promise<TournamentChampion | null> {
  if (tournament.status !== TournamentStatus.COMPLETED) return null;

  const finalMatch = await prisma.match.findFirst({
    where: {
      tournamentId: tournament.id,
      ...(tournament.structure === TournamentStructure.GROUP_KNOCKOUT
        ? { stage: MatchStage.KNOCKOUT }
        : {}),
    },
    orderBy: [{ round: "desc" }, { id: "desc" }],
    include: {
      winner: {
        include: { members: { include: { membership: { include: { user: true } } } } },
      },
    },
  });
  if (!finalMatch?.winner) return null;

  return {
    teamName: finalMatch.winner.name,
    playerNames: finalMatch.winner.members.map((member) => member.membership.user.name.trim()),
  };
}
