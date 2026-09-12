import { describe, expect, it } from "vitest";
import { getPendingBracketRounds } from "./pendingBracketRounds";

describe("getPendingBracketRounds", () => {
  it("projects the final for a three-entrant bracket", () => {
    expect(getPendingBracketRounds(3, [1])).toEqual([
      { round: 2, matchCount: 1 },
    ]);
  });

  it("projects every unresolved round for a five-entrant bracket", () => {
    expect(getPendingBracketRounds(5, [1])).toEqual([
      { round: 2, matchCount: 2 },
      { round: 3, matchCount: 1 },
    ]);
  });

  it("does not project rounds that already exist", () => {
    expect(getPendingBracketRounds(4, [1, 2])).toEqual([]);
  });
});
