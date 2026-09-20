/** Bracket round naming by match count: Final, Semifinal, Quarterfinal… */
export function roundLabel(matchCount: number): string {
  if (matchCount === 1) return "Final";
  if (matchCount === 2) return "Semifinal";
  if (matchCount === 4) return "Quarterfinal";
  return `Round of ${matchCount * 2}`;
}
