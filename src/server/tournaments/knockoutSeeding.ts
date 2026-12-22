export class InvalidBracketSizeError extends Error {
  constructor(size: number) {
    super(`Bracket size must be a power of 2, got ${size}`);
    this.name = "InvalidBracketSizeError";
  }
}

function isPowerOfTwo(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0;
}

/**
 * Standard recursive bracket-seeding construction: seed 1 and 2 can only
 * meet in the final, 1-4 can't meet before the semis, etc. For n=8 this
 * produces [1,8,4,5,2,7,3,6] -> pairs (1,8) (4,5) (2,7) (3,6), matching
 * the spec's QF1-QF4 example exactly.
 */
export function seedOrder(n: number): number[] {
  if (n === 1) return [1];
  const prev = seedOrder(n / 2);
  return prev.flatMap((s) => [s, n + 1 - s]);
}

/**
 * `rankedEntrantIds` must already be rank-1-first and sliced to the
 * Knockout cutoff size (a power of 2, validated upstream at finalization).
 */
export function seedKnockoutBracket(
  rankedEntrantIds: string[],
): Array<[string, string]> {
  const n = rankedEntrantIds.length;
  if (!isPowerOfTwo(n)) {
    throw new InvalidBracketSizeError(n);
  }

  const order = seedOrder(n);
  const pairs: Array<[string, string]> = [];
  for (let i = 0; i < order.length; i += 2) {
    pairs.push([
      rankedEntrantIds[order[i] - 1],
      rankedEntrantIds[order[i + 1] - 1],
    ]);
  }
  return pairs;
}
