export type PendingBracketRound = {
  round: number;
  matchCount: number;
};

export function getPendingBracketRounds(
  entrantCount: number,
  generatedRounds: number[],
): PendingBracketRound[] {
  const bracketSize = Math.max(
    2,
    2 ** Math.ceil(Math.log2(Math.max(1, entrantCount))),
  );
  const totalRounds = Math.log2(bracketSize);

  return Array.from({ length: totalRounds }, (_, index) => index + 1)
    .filter((round) => !generatedRounds.includes(round))
    .map((round) => ({
      round,
      matchCount: bracketSize / 2 ** round,
    }));
}
