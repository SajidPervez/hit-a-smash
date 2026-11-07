/**
 * The club's play order. Matches play in the order they come back from the
 * database (tournament, round, creation) unless an admin has moved one: a match
 * with a `playRank` goes ahead of every unranked match, lowest rank first.
 * Ranked matches keep their relative order; unranked ones keep the order they
 * arrived in. Pass the matches in that default order.
 */
export function byPlayRank<T extends { playRank: number | null }>(matches: T[]): T[] {
  const ranked = matches
    .filter((match) => match.playRank !== null)
    .sort((a, b) => a.playRank! - b.playRank!);
  const unranked = matches.filter((match) => match.playRank === null);
  return [...ranked, ...unranked];
}
