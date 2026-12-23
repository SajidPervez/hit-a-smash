import { seedOrder } from "@/lib/seedOrder";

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
