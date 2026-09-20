export type GroupMatchResult = {
  entrantAId: string;
  entrantBId: string;
  winnerId: string;
  // Only games that reached a valid final score. A Forfeit's abandoned
  // game is never included here — that filtering is the caller's job
  // (see CONTEXT.md's Forfeit entry), not this pure function's.
  games: Array<{ scoreA: number; scoreB: number }>;
};

export type TiebreakLevel = "wins" | "head-to-head" | "point-ratio" | "coin-toss";

export type StandingsRow = {
  entrantId: string;
  rank: number;
  wins: number;
  losses: number;
  pointRatio: number;
  pointsWon: number;
  pointsLost: number;
  resolvedBy: TiebreakLevel;
};

export type CoinTossLogEntry = {
  tiedEntrantIds: string[];
  seed: string;
  resolvedOrder: string[];
};

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  let state = seed | 0;
  return function random() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic order for a set of still-tied entrants, reproducible from
 * data alone (tournamentId + the tied entrant IDs) rather than a stored
 * random seed — auditable without persisting extra state.
 */
function deterministicOrder(
  tournamentId: string,
  ids: string[],
): { order: string[]; seed: string } {
  const sortedIds = [...ids].sort();
  const seed = `${tournamentId}:${sortedIds.join(",")}`;
  const random = mulberry32(hashString(seed));
  const order = [...sortedIds];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { order, seed };
}

/**
 * BWF-style group standings: match wins, then (2-way ties only)
 * head-to-head, then point ratio across every game in the group stage,
 * then a deterministic coin toss for anything still exactly tied.
 */
export function computeGroupStandings(input: {
  tournamentId: string;
  entrantIds: string[];
  results: GroupMatchResult[];
}): { standings: StandingsRow[]; coinTossLog: CoinTossLogEntry[] } {
  const wins = new Map<string, number>();
  const losses = new Map<string, number>();
  const pointsWon = new Map<string, number>();
  const pointsLost = new Map<string, number>();
  for (const id of input.entrantIds) {
    wins.set(id, 0);
    losses.set(id, 0);
    pointsWon.set(id, 0);
    pointsLost.set(id, 0);
  }

  const headToHead = new Map<string, string>();

  for (const m of input.results) {
    const loserId = m.winnerId === m.entrantAId ? m.entrantBId : m.entrantAId;
    wins.set(m.winnerId, (wins.get(m.winnerId) ?? 0) + 1);
    losses.set(loserId, (losses.get(loserId) ?? 0) + 1);

    for (const g of m.games) {
      pointsWon.set(m.entrantAId, (pointsWon.get(m.entrantAId) ?? 0) + g.scoreA);
      pointsLost.set(m.entrantAId, (pointsLost.get(m.entrantAId) ?? 0) + g.scoreB);
      pointsWon.set(m.entrantBId, (pointsWon.get(m.entrantBId) ?? 0) + g.scoreB);
      pointsLost.set(m.entrantBId, (pointsLost.get(m.entrantBId) ?? 0) + g.scoreA);
    }

    headToHead.set([m.entrantAId, m.entrantBId].sort().join("|"), m.winnerId);
  }

  function pointRatio(id: string): number {
    const won = pointsWon.get(id) ?? 0;
    const lost = pointsLost.get(id) ?? 0;
    const ratio = lost === 0 ? won : won / lost;
    return Math.round(ratio * 10000) / 10000;
  }

  const coinTossLog: CoinTossLogEntry[] = [];

  function resolveByPointRatioThenCoinToss(
    ids: string[],
  ): { id: string; resolvedBy: TiebreakLevel }[] {
    const ratioGroups = new Map<number, string[]>();
    for (const id of ids) {
      const ratio = pointRatio(id);
      if (!ratioGroups.has(ratio)) ratioGroups.set(ratio, []);
      ratioGroups.get(ratio)!.push(id);
    }
    const ratios = [...ratioGroups.keys()].sort((a, b) => b - a);

    const result: { id: string; resolvedBy: TiebreakLevel }[] = [];
    for (const r of ratios) {
      const tiedIds = ratioGroups.get(r)!;
      if (tiedIds.length === 1) {
        result.push({ id: tiedIds[0], resolvedBy: "point-ratio" });
        continue;
      }
      const { order, seed } = deterministicOrder(input.tournamentId, tiedIds);
      coinTossLog.push({
        tiedEntrantIds: [...tiedIds].sort(),
        seed,
        resolvedOrder: order,
      });
      for (const id of order) {
        result.push({ id, resolvedBy: "coin-toss" });
      }
    }
    return result;
  }

  const byWins = new Map<number, string[]>();
  for (const id of input.entrantIds) {
    const w = wins.get(id)!;
    if (!byWins.has(w)) byWins.set(w, []);
    byWins.get(w)!.push(id);
  }
  const winCounts = [...byWins.keys()].sort((a, b) => b - a);

  const rows: StandingsRow[] = [];
  let rank = 1;
  for (const w of winCounts) {
    const group = byWins.get(w)!;
    let ordered: { id: string; resolvedBy: TiebreakLevel }[];

    if (group.length === 1) {
      ordered = [{ id: group[0], resolvedBy: "wins" }];
    } else if (group.length === 2) {
      const h2hWinner = headToHead.get([group[0], group[1]].sort().join("|"));
      if (h2hWinner) {
        const loser = group.find((id) => id !== h2hWinner)!;
        ordered = [
          { id: h2hWinner, resolvedBy: "head-to-head" },
          { id: loser, resolvedBy: "head-to-head" },
        ];
      } else {
        // Shouldn't happen in a complete round robin (every pair has
        // played), but degrade gracefully rather than crash.
        ordered = resolveByPointRatioThenCoinToss(group);
      }
    } else {
      ordered = resolveByPointRatioThenCoinToss(group);
    }

    for (const o of ordered) {
      rows.push({
        entrantId: o.id,
        rank: rank++,
        wins: w,
        losses: losses.get(o.id)!,
        pointRatio: pointRatio(o.id),
        pointsWon: pointsWon.get(o.id)!,
        pointsLost: pointsLost.get(o.id)!,
        resolvedBy: o.resolvedBy,
      });
    }
  }

  return { standings: rows, coinTossLog };
}
