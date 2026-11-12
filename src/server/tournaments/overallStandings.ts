import type { StandingsRow } from "./groupStandings";

export type KnockoutMatchResult = {
  round: number;
  entrantAId: string;
  /** Null for a bye: the entrant advances without playing. */
  entrantBId: string | null;
  winnerId: string | null;
  games: Array<{ scoreA: number; scoreB: number }>;
};

export type OverallStandingsRow = StandingsRow & {
  /** How far the entrant got in the knockout, or null if it never reached it. */
  placement: string | null;
};

function eliminatedLabel(matchesInRound: number): string {
  if (matchesInRound <= 1) return "Runner-up";
  if (matchesInRound === 2) return "Semi-finalist";
  if (matchesInRound === 4) return "Quarter-finalist";
  return `Round of ${matchesInRound * 2}`;
}

/**
 * One standings table for a whole Group + Knockout tournament. Until the
 * bracket exists it is the group standings. Once it does, entrants who reached
 * the knockout rank above those who did not, ordered by how far they got
 * (champion, runner-up, semi-finalists...), with group rank breaking ties
 * between entrants knocked out in the same round. Wins, losses and points also
 * count knockout matches, so the record on the row is the whole tournament's.
 *
 * Group standings stay the seeding source of truth; this never feeds back into
 * the bracket.
 */
export function computeOverallStandings(input: {
  groupStandings: StandingsRow[];
  knockoutMatches: KnockoutMatchResult[];
}): OverallStandingsRow[] {
  const { groupStandings, knockoutMatches } = input;

  const matchesPerRound = new Map<number, number>();
  const qualified = new Set<string>();
  for (const m of knockoutMatches) {
    matchesPerRound.set(m.round, (matchesPerRound.get(m.round) ?? 0) + 1);
    qualified.add(m.entrantAId);
    if (m.entrantBId) qualified.add(m.entrantBId);
  }
  const finalRound = Math.max(0, ...matchesPerRound.keys());

  const wins = new Map<string, number>();
  const losses = new Map<string, number>();
  const pointsWon = new Map<string, number>();
  const pointsLost = new Map<string, number>();
  const add = (map: Map<string, number>, id: string, n: number) =>
    map.set(id, (map.get(id) ?? 0) + n);
  // Round an entrant lost in, if any.
  const eliminatedIn = new Map<string, number>();
  let championId: string | null = null;

  for (const m of knockoutMatches) {
    // A bye plays nothing, so it is neither a win nor a loss.
    if (!m.entrantBId || !m.winnerId) continue;
    const loserId = m.winnerId === m.entrantAId ? m.entrantBId : m.entrantAId;
    add(wins, m.winnerId, 1);
    add(losses, loserId, 1);
    eliminatedIn.set(loserId, m.round);
    if (m.round === finalRound) championId = m.winnerId;
    for (const g of m.games) {
      add(pointsWon, m.entrantAId, g.scoreA);
      add(pointsLost, m.entrantAId, g.scoreB);
      add(pointsWon, m.entrantBId, g.scoreB);
      add(pointsLost, m.entrantBId, g.scoreA);
    }
  }

  const rows = groupStandings.map((row) => {
    const id = row.entrantId;
    const exit = eliminatedIn.get(id);
    let placement: string | null = null;
    if (id === championId) placement = "Champion";
    else if (exit !== undefined) placement = eliminatedLabel(matchesPerRound.get(exit) ?? 0);
    else if (qualified.has(id)) placement = "In knockout";

    // Higher is better: alive (or champion) beats any exit round, which beats
    // never having reached the knockout.
    const depth = !qualified.has(id)
      ? -1
      : exit !== undefined
        ? exit
        : Number.POSITIVE_INFINITY;
    return {
      depth,
      row: {
        ...row,
        wins: row.wins + (wins.get(id) ?? 0),
        losses: row.losses + (losses.get(id) ?? 0),
        pointsWon: row.pointsWon + (pointsWon.get(id) ?? 0),
        pointsLost: row.pointsLost + (pointsLost.get(id) ?? 0),
        placement,
      },
    };
  });

  rows.sort((a, b) => {
    if (a.depth !== b.depth) return a.depth > b.depth ? -1 : 1;
    return a.row.rank - b.row.rank;
  });

  return rows.map(({ row }, index) => {
    const pointsTotal = row.pointsWon + row.pointsLost;
    return {
      ...row,
      rank: index + 1,
      pointRatio:
        pointsTotal === 0
          ? 0
          : Math.round(
              (row.pointsLost === 0 ? row.pointsWon : row.pointsWon / row.pointsLost) * 10000,
            ) / 10000,
    };
  });
}
