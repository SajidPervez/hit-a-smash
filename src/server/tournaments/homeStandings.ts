import { prisma } from "@/lib/prisma";
import { TournamentStatus, TournamentStructure } from "@/generated/prisma/enums";
import { assignEntrantBadges, formatEntrantLabel, type EntrantBadge } from "@/lib/entrantColors";
import { getOverallStandings } from "./groupMatchService";

export type HomeStandingsRow = {
  entrantId: string;
  rank: number;
  wins: number;
  losses: number;
  pointRatio: number;
  pointsWon: number;
  pointsLost: number;
  name: string;
  badge: EntrantBadge | undefined;
  /** How far the entrant got in the knockout; null before it or if never reached. */
  placement: string | null;
};

export type HomeStandings = {
  tournamentId: string;
  title: string;
  knockoutCutoff: number | null;
  rows: HomeStandingsRow[];
};

/**
 * The standings the Home page shows for a live Group + Knockout
 * tournament, or null when there is nothing worth showing: another structure,
 * a tournament that is not running, or no group match decided yet. Names and
 * badge numbers come from the same entrant order the tournament page uses, so
 * both tables read the same.
 */
export async function getHomeStandings(tournament: {
  id: string;
  title: string;
  structure: string;
  status: string;
  knockoutCutoff: number | null;
}): Promise<HomeStandings | null> {
  if (
    tournament.structure !== TournamentStructure.GROUP_KNOCKOUT ||
    tournament.status !== TournamentStatus.ACTIVE
  ) {
    return null;
  }

  const [entrants, standings] = await Promise.all([
    prisma.entrant.findMany({
      where: { tournamentId: tournament.id },
      orderBy: { id: "asc" },
      include: { members: { include: { membership: { include: { user: true } } } } },
    }),
    getOverallStandings(tournament.id),
  ]);
  if (standings.every((row) => row.wins + row.losses === 0)) return null;

  const badges = assignEntrantBadges(entrants);
  const entrantById = new Map(entrants.map((entrant) => [entrant.id, entrant]));

  return {
    tournamentId: tournament.id,
    title: tournament.title,
    knockoutCutoff: tournament.knockoutCutoff,
    rows: standings.map((row) => {
      const entrant = entrantById.get(row.entrantId);
      return {
        entrantId: row.entrantId,
        rank: row.rank,
        wins: row.wins,
        losses: row.losses,
        pointRatio: row.pointRatio,
        pointsWon: row.pointsWon,
        pointsLost: row.pointsLost,
        name: entrant
          ? formatEntrantLabel(
              entrant.members.map((member) => ({
                name: member.membership.user.name,
                skillLevel: member.membership.skillLevel,
              })),
              entrant.name,
            )
          : "Unknown",
        badge: badges.get(row.entrantId),
        placement: row.placement,
      };
    }),
  };
}
