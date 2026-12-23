/**
 * Standard recursive bracket-seeding construction: seed 1 and 2 can only
 * meet in the final, 1-4 can't meet before the semis, etc. For n=8 this
 * produces [1,8,4,5,2,7,3,6] -> pairs (1,8) (4,5) (2,7) (3,6), matching
 * the spec's QF1-QF4 example exactly.
 *
 * Pure, so it lives in src/lib: the knockout service and the public bracket
 * generator both use it.
 */
export function seedOrder(n: number): number[] {
  if (n === 1) return [1];
  const prev = seedOrder(n / 2);
  return prev.flatMap((s) => [s, n + 1 - s]);
}
