/**
 * Whether a group/knockout match is best of 3 or a single game. The group
 * stage follows `bestOf3`. The knockout stage (final included) follows
 * `knockoutBestOf3` when it is set, and `bestOf3` when it is null, which is how
 * tournaments from before that column behave.
 */
export function isBestOf3Match(
  tournament: { bestOf3: boolean; knockoutBestOf3: boolean | null },
  stage: "GROUP" | "KNOCKOUT" | null,
): boolean {
  if (stage === "KNOCKOUT") return tournament.knockoutBestOf3 ?? tournament.bestOf3;
  return tournament.bestOf3;
}

/** Games a side needs to win the match. */
export function gamesToWinFor(
  tournament: { bestOf3: boolean; knockoutBestOf3: boolean | null },
  stage: "GROUP" | "KNOCKOUT" | null,
): number {
  return isBestOf3Match(tournament, stage) ? 2 : 1;
}
