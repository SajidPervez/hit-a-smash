import { prisma } from "@/lib/prisma";
import type { TournamentFormat } from "@/generated/prisma/enums";

export type LeaderboardRow = {
  membershipId: string;
  name: string;
  wins: number;
  losses: number;
  winPct: number | null;
};

/**
 * All-time W/L standings for a club, aggregated across every decided match
 * (any tournament status — a cancelled tournament's already-recorded results
 * still count) in that club's history. Byes (no real opponent) don't count.
 */
export async function getClubLeaderboard(
  clubId: string,
  format?: TournamentFormat,
): Promise<LeaderboardRow[]> {
  const [memberships, decidedMatches] = await Promise.all([
    prisma.membership.findMany({
      where: { clubId, status: { not: "REMOVED" } },
      include: { user: true },
    }),
    prisma.match.findMany({
      where: {
        tournament: { clubId, ...(format ? { format } : {}) },
        winnerId: { not: null },
        entrantBId: { not: null },
      },
      select: {
        winnerId: true,
        entrantAId: true,
        entrantBId: true,
        entrantA: { select: { members: { select: { membershipId: true } } } },
        entrantB: { select: { members: { select: { membershipId: true } } } },
      },
    }),
  ]);

  const record = new Map<string, { wins: number; losses: number }>();
  const bump = (membershipId: string, field: "wins" | "losses") => {
    const current = record.get(membershipId) ?? { wins: 0, losses: 0 };
    current[field] += 1;
    record.set(membershipId, current);
  };

  for (const match of decidedMatches) {
    const winningSide =
      match.winnerId === match.entrantAId ? match.entrantA : match.entrantB!;
    const losingSide =
      match.winnerId === match.entrantAId ? match.entrantB! : match.entrantA;

    for (const m of winningSide.members) bump(m.membershipId, "wins");
    for (const m of losingSide.members) bump(m.membershipId, "losses");
  }

  const rows: LeaderboardRow[] = memberships.map((m) => {
    const { wins, losses } = record.get(m.id) ?? { wins: 0, losses: 0 };
    const total = wins + losses;
    return {
      membershipId: m.id,
      name: m.user.name,
      wins,
      losses,
      winPct: total > 0 ? Math.round((wins / total) * 100) : null,
    };
  });

  rows.sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    if ((b.winPct ?? -1) !== (a.winPct ?? -1)) return (b.winPct ?? -1) - (a.winPct ?? -1);
    return a.name.localeCompare(b.name);
  });

  return rows;
}
