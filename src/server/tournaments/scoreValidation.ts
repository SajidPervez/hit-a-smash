/**
 * Validates a final badminton game score. A game to 21, win by 2, capped
 * at 30 (sudden death — 30 wins outright even by a 1-point margin).
 */
export function isValidBadmintonScore(winner: number, loser: number): boolean {
  if (!Number.isInteger(winner) || !Number.isInteger(loser)) return false;
  if (winner < 0 || loser < 0) return false;
  if (winner <= loser) return false;
  if (winner > 30) return false;
  if (winner === 30) return loser === 29;
  if (winner < 21) return false;
  if (winner === 21) return loser <= 19;
  return loser === winner - 2;
}
