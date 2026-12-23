export type RoundRobinPairing = { entrantAId: string; entrantBId: string | null };
export type RoundRobinRound = { round: number; pairings: RoundRobinPairing[] };

/**
 * Standard circle/polygon method: fix the first entrant, rotate the rest
 * clockwise each round. Even N -> N-1 rounds, N/2 pairings/round. Odd N ->
 * a placeholder slot is added, producing N rounds with one entrant resting
 * (entrantBId: null, a Rest round) each round, rotating who sits out.
 * Every pair of real entrants appears in exactly one round either way.
 */
export function generateRoundRobinSchedule(
  entrantIds: string[],
): RoundRobinRound[] {
  if (entrantIds.length < 2) return [];

  const slots: (string | null)[] = [...entrantIds];
  if (slots.length % 2 === 1) slots.push(null);
  const m = slots.length;
  const numRounds = m - 1;

  const rounds: RoundRobinRound[] = [];
  let current = slots;

  for (let r = 0; r < numRounds; r++) {
    const pairings: RoundRobinPairing[] = [];
    for (let i = 0; i < m / 2; i++) {
      const a = current[i];
      const b = current[m - 1 - i];
      if (a === null) {
        pairings.push({ entrantAId: b as string, entrantBId: null });
      } else if (b === null) {
        pairings.push({ entrantAId: a, entrantBId: null });
      } else {
        pairings.push({ entrantAId: a, entrantBId: b });
      }
    }
    rounds.push({ round: r + 1, pairings });

    const fixed = current[0];
    const rest = current.slice(1);
    const rotated = [rest[rest.length - 1], ...rest.slice(0, rest.length - 1)];
    current = [fixed, ...rotated];
  }

  return rounds;
}
